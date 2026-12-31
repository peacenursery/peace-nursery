"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOutlet } from "@/lib/outlet-guard";
import { recordAudit } from "@/lib/audit";
import { rateLimit, userKey } from "@/lib/rate-limit";
import { idSchema, optionalTextSchema, parseOrThrow, textSchema } from "@/lib/validation";
import { toPaise } from "@/lib/commerce/money";
import { cancelWithdrawal, requestWithdrawal } from "@/lib/settlement";
import { UserError } from "@/lib/user-error";

/**
 * A partner's wallet, from its own panel: ask Peace Nursery to pay out what
 * it has earned, or take an open request back. Owners and managers only
 * (`outlet_earnings:withdraw`). Paying it is finance's job (lib/actions/finance.ts).
 */

const requestSchema = z.object({
  /** Rupees. */
  amount: z.number().finite().positive("Enter an amount").max(10_000_000, "That's more than any wallet holds"),
  /** Bank account + IFSC, or a UPI id: where Peace Nursery should send it. */
  payoutDetails: textSchema(300, "Where to pay you"),
  note: optionalTextSchema(300).optional(),
});

export async function requestOutletWithdrawal(slug: string, input: { amount: number; payoutDetails: string; note?: string }) {
  const access = await requireOutlet(slug, "outlet_earnings", "withdraw");
  if (!rateLimit(`withdraw:${userKey(access.userId)}`, 10, 60 * 60_000)) {
    throw new UserError("Too many requests. Try again in a while.");
  }
  const data = parseOrThrow(requestSchema, input);
  const request = await requestWithdrawal({
    outletId: access.outlet.id,
    amountPaise: toPaise(data.amount),
    payoutDetails: data.payoutDetails,
    note: data.note,
    actorId: access.userId,
  });
  await recordAudit({
    action: "WITHDRAWAL_REQUESTED",
    resource: "outlet",
    resourceId: access.outlet.id,
    newData: { requestId: request.id, amount: data.amount, payoutDetails: data.payoutDetails },
  });
  revalidatePath(`/outlet/${slug}/earnings`);
  revalidatePath("/admin/finance");
  return request.id;
}

export async function cancelOutletWithdrawal(slug: string, requestId: string) {
  const access = await requireOutlet(slug, "outlet_earnings", "withdraw");
  const id = parseOrThrow(idSchema, requestId);
  await cancelWithdrawal({ outletId: access.outlet.id, requestId: id, actorId: access.userId });
  await recordAudit({ action: "WITHDRAWAL_CANCELLED", resource: "outlet", resourceId: access.outlet.id, newData: { requestId: id } });
  revalidatePath(`/outlet/${slug}/earnings`);
  revalidatePath("/admin/finance");
}

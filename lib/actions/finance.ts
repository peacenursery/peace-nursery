"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth-guard";
import { recordAudit } from "@/lib/audit";
import { idSchema, optionalTextSchema, parseOrThrow, textSchema } from "@/lib/validation";
import { adjustOutletLedger, approveWithdrawal, markWithdrawalPaid, rejectWithdrawal } from "@/lib/settlement";
import { toPaise } from "@/lib/commerce/money";
import { WITHDRAWAL_METHODS } from "@/lib/constants";
import { refuseOwnShop } from "@/lib/outlet-guard";
import { UserError } from "@/lib/user-error";

/**
 * Finance: what Peace Nursery takes per category, corrections to a
 * partner's wallet, and paying the withdrawals partners ask for — offline,
 * by cash, bank transfer or UPI. Every write needs `finance:update` and is
 * audited.
 */

const commissionSchema = z.object({
  categoryId: idSchema,
  percent: z.number().min(0).max(50).nullable(),
});

/** Commission on outlet products in a platform category; null falls back to the default. */
export async function setCategoryCommission(input: { categoryId: string; percent: number | null }) {
  await requirePermission("finance", "update");
  const data = parseOrThrow(commissionSchema, input);
  const before = await prisma.category.findUnique({
    where: { id: data.categoryId },
    select: { ownerOutletId: true, commissionRate: true },
  });
  if (!before || before.ownerOutletId) throw new UserError("Only platform categories carry a commission");
  await prisma.category.update({ where: { id: data.categoryId }, data: { commissionRate: data.percent } });
  await recordAudit({
    action: "UPDATED",
    resource: "category",
    resourceId: data.categoryId,
    oldData: { commissionRate: before.commissionRate === null ? null : Number(before.commissionRate) },
    newData: { commissionRate: data.percent },
  });
  revalidatePath("/admin/finance");
}

const adjustSchema = z.object({
  outletId: idSchema,
  /** Rupees, signed: + credit the outlet (or it paid cash back in), − charge it. */
  amount: z.number().finite().refine((n) => n !== 0 && Math.abs(n) <= 1_000_000, "Enter an amount"),
  note: textSchema(300, "Reason"),
});

export async function adjustOutletBalance(input: { outletId: string; amount: number; note: string }) {
  const session = await requirePermission("finance", "update");
  const data = parseOrThrow(adjustSchema, input);
  await refuseOwnShop(session.user.id, data.outletId);
  const entry = await adjustOutletLedger({
    outletId: data.outletId,
    amountPaise: toPaise(data.amount),
    note: data.note,
    actorId: session.user!.id!,
  });
  await recordAudit({
    action: "LEDGER_ADJUSTED",
    resource: "outlet",
    resourceId: data.outletId,
    newData: { entryId: entry.id, amount: data.amount, note: data.note },
  });
  revalidatePath("/admin/finance");
}

const paySchema = z.object({
  requestId: idSchema,
  method: z.enum(Object.keys(WITHDRAWAL_METHODS) as [keyof typeof WITHDRAWAL_METHODS], { message: "Choose how it was paid" }),
  /** Bank/UPI reference, or who handed the cash over and to whom. */
  reference: textSchema(120, "Reference"),
  note: optionalTextSchema(300).optional(),
});

async function refuseOwnRequest(userId: string, requestId: string) {
  const request = await prisma.withdrawalRequest.findUnique({ where: { id: requestId }, select: { outletId: true } });
  await refuseOwnShop(userId, request?.outletId);
}

/** Record that a partner's withdrawal was paid offline. Writes the wallet debit. */
export async function payWithdrawal(input: { requestId: string; method: string; reference: string; note?: string }) {
  const session = await requirePermission("finance", "update");
  const data = parseOrThrow(paySchema, input);
  await refuseOwnRequest(session.user.id, data.requestId);
  const paid = await markWithdrawalPaid({
    requestId: data.requestId,
    method: data.method,
    reference: data.reference,
    note: data.note,
    actorId: session.user!.id!,
  });
  await recordAudit({
    action: "WITHDRAWAL_PAID",
    resource: "outlet",
    resourceId: paid.outletId,
    newData: {
      requestId: paid.id,
      amount: paid.amount / 100,
      method: data.method,
      reference: data.reference,
      note: data.note ?? null,
      payoutDetails: paid.payoutDetails,
    },
  });
  revalidatePath("/admin/finance");
}

/** Agree to a withdrawal before sending the money. The outlet can't cancel after this. */
export async function agreeWithdrawal(requestId: string) {
  const session = await requirePermission("finance", "update");
  const id = parseOrThrow(idSchema, requestId);
  await refuseOwnRequest(session.user.id, id);
  const req = await approveWithdrawal({ requestId: id, actorId: session.user.id });
  await recordAudit({
    action: "WITHDRAWAL_APPROVED",
    resource: "outlet",
    resourceId: req.outletId,
    newData: { requestId: req.id, amount: req.amount / 100 },
  });
  revalidatePath("/admin/finance");
}

const rejectSchema = z.object({ requestId: idSchema, reason: textSchema(300, "Reason") });

/** Turn a withdrawal request down, with the reason the outlet will see. */
export async function declineWithdrawal(input: { requestId: string; reason: string }) {
  const session = await requirePermission("finance", "update");
  const data = parseOrThrow(rejectSchema, input);
  await refuseOwnRequest(session.user.id, data.requestId);
  const req = await rejectWithdrawal({ requestId: data.requestId, reason: data.reason, actorId: session.user!.id! });
  await recordAudit({
    action: "WITHDRAWAL_REJECTED",
    resource: "outlet",
    resourceId: req.outletId,
    newData: { requestId: req.id, amount: req.amount / 100, reason: data.reason },
  });
  revalidatePath("/admin/finance");
}

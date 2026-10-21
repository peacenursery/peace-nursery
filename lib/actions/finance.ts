"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth-guard";
import { recordAudit } from "@/lib/audit";
import { idSchema, parseOrThrow, textSchema } from "@/lib/validation";
import { adjustOutletLedger, payOut } from "@/lib/settlement";
import { toPaise } from "@/lib/commerce/money";

/**
 * Finance (plan §8, §9.2): who the partners are paid through, what Peace
 * Nursery takes per category, and corrections to an outlet's ledger. Every
 * write needs `finance:update` and is audited.
 */

const accountSchema = z.object({
  outletId: idSchema,
  accountId: z
    .string()
    .trim()
    .regex(/^acc_[A-Za-z0-9]{6,32}$/, "A Razorpay linked account id looks like acc_XXXXXXXXXXXXXX")
    .nullable(),
});

/** The Route linked account a partner is paid into, once its KYC has cleared in Razorpay. */
export async function setOutletRouteAccount(input: { outletId: string; accountId: string | null }) {
  await requirePermission("finance", "update");
  const data = parseOrThrow(accountSchema, input);
  const before = await prisma.outlet.findUnique({
    where: { id: data.outletId },
    select: { type: true, status: true, razorpayAccountId: true },
  });
  if (before?.type !== "PARTNER") throw new Error("Only partner outlets are paid out");
  if (!data.accountId && before.status === "ACTIVE") {
    throw new Error("Suspend the outlet before removing the account it's paid into");
  }
  await prisma.outlet.update({ where: { id: data.outletId }, data: { razorpayAccountId: data.accountId } });
  await recordAudit({
    action: "UPDATED",
    resource: "outlet",
    resourceId: data.outletId,
    oldData: { razorpayAccountId: before.razorpayAccountId },
    newData: { razorpayAccountId: data.accountId },
  });
  revalidatePath("/admin/finance");
}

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
  if (!before || before.ownerOutletId) throw new Error("Only platform categories carry a commission");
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

/** Try the payout again now (after fixing the account, say), instead of waiting for the daily run. */
export async function payOutletNow(outletId: string) {
  await requirePermission("finance", "update");
  const id = parseOrThrow(idSchema, outletId);
  const sent = await payOut(id);
  await recordAudit({ action: "PAYOUT_SENT", resource: "outlet", resourceId: id, newData: { paise: sent } });
  revalidatePath("/admin/finance");
  return sent;
}

"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { recordAudit } from "@/lib/audit";
import { can, requirePermission } from "@/lib/auth-guard";
import { invalidateRules } from "@/lib/cache/invalidate";
import { ADMIN_ITEMS_PER_PAGE, isHighRiskRule } from "@/lib/constants";
import { idSchema, pageSlice, parseOrThrow } from "@/lib/validation";
import { simpleCouponRule, simpleCouponSchema, type SimpleCouponInput } from "@/lib/coupon-rule";
import { UserError } from "@/lib/user-error";

/**
 * Peace Nursery's own discount codes, made from the simple form on
 * /admin/coupons. Same rule engine as /admin/rules, minus the knobs: a big
 * discount still waits for a second admin (publishRule's check), so it is
 * saved as a draft and finished on its rule page.
 */
export async function createStoreCoupon(input: SimpleCouponInput) {
  const session = await requirePermission("coupon", "create");
  const actorId = session.user!.id!;
  const data = parseOrThrow(simpleCouponSchema, input);
  if (await prisma.couponCode.findUnique({ where: { code: data.code } })) {
    throw new UserError("That code is taken. Try another.");
  }

  const fields = simpleCouponRule(data);
  // Going live is publishing, which takes coupon:update (publishRule). Without
  // it the coupon waits as a draft, like a high-risk one.
  const canPublish = await can("coupon", "update");
  const needsApproval = !canPublish || isHighRiskRule({
    actions: fields.actions,
    conditions: fields.conditions,
    maximumDiscount: fields.maximumDiscount,
    scopeCount: 0,
  });

  const rule = await prisma.commerceRule.create({
    data: {
      name: `Coupon ${data.code}`,
      slug: `coupon-${data.code.toLowerCase()}-${Date.now().toString(36)}`,
      description: data.description ?? `${data.type === "PERCENT" ? `${data.value}%` : `₹${data.value}`} off`,
      ...fields,
      status: needsApproval ? "DRAFT" : "ACTIVE",
      createdBy: actorId,
      updatedBy: actorId,
      couponCode: { create: { code: data.code } },
    },
  });
  await prisma.ruleAuditLog.create({
    data: { ruleId: rule.id, action: needsApproval ? "CREATED" : "PUBLISHED", actor: actorId, newData: data },
  });
  invalidateRules(rule.id);
  return { id: rule.id, live: !needsApproval };
}

/**
 * One page of Peace Nursery's coupons (not the shops' own), newest first,
 * with totals across all of them: how many, how many are live, and the
 * discount they have given.
 */
export async function getStoreCoupons(pageNo: unknown = 1) {
  await requirePermission("coupon", "read");
  const page = pageSlice(pageNo, ADMIN_ITEMS_PER_PAGE);
  const where = { type: "COUPON_RULE", ownerOutletId: null, status: { not: "ARCHIVED" }, couponCode: { isNot: null } };
  const now = new Date();
  const [rules, total, live, given] = await Promise.all([
    prisma.commerceRule.findMany({
      where,
      include: { couponCode: { include: { redemptions: { select: { amount: true } } } } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: page.skip,
      take: page.take,
    }),
    prisma.commerceRule.count({ where }),
    prisma.commerceRule.count({ where: { ...where, status: "ACTIVE", OR: [{ endAt: null }, { endAt: { gte: now } }] } }),
    prisma.couponRedemption.aggregate({
      where: { couponCode: { rule: { type: "COUPON_RULE", ownerOutletId: null, status: { not: "ARCHIVED" } } } },
      _sum: { amount: true },
    }),
  ]);
  const rows = rules.map((r) => ({
    id: r.id,
    code: r.couponCode!.code,
    status: r.status,
    visibility: r.visibility,
    action: r.actions as { type: string; value: number },
    conditions: r.conditions as { rules?: Array<{ field?: string; value?: number }> },
    maximumDiscount: r.maximumDiscount === null ? null : Number(r.maximumDiscount),
    usageLimit: r.usageLimit,
    perUserLimit: r.perUserLimit,
    usedCount: r.usedCount,
    endAt: r.endAt,
    discountGiven: r.couponCode!.redemptions.reduce((s, x) => s + Number(x.amount), 0),
  }));
  return { rows, total, live, given: Number(given._sum.amount ?? 0) };
}

/**
 * Every shop's own coupons, for oversight: what each shop is running, how
 * big, and what it has given. Waiting-for-approval ones first.
 */
export async function getShopCoupons(pageNo: unknown = 1) {
  await requirePermission("coupon", "read");
  const page = pageSlice(pageNo, ADMIN_ITEMS_PER_PAGE);
  const where = { type: "COUPON_RULE", ownerOutletId: { not: null }, status: { not: "ARCHIVED" }, couponCode: { isNot: null } };
  const [rules, total] = await Promise.all([
    prisma.commerceRule.findMany({
      where,
      include: {
        couponCode: { include: { redemptions: { select: { amount: true } } } },
        ownerOutlet: { select: { id: true, name: true, slug: true, status: true } },
      },
      // "PENDING_APPROVAL" sorts after "ACTIVE" and before "PAUSED"; waiting
      // ones are pulled to the top below.
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: page.skip,
      take: page.take,
    }),
    prisma.commerceRule.count({ where }),
  ]);
  const rows = rules
    .map((r) => ({
      id: r.id,
      code: r.couponCode!.code,
      status: r.status,
      outlet: r.ownerOutlet,
      action: r.actions as { type: string; value: number },
      conditions: r.conditions as { rules?: Array<{ field?: string; operator?: string; value?: number }> },
      maximumDiscount: r.maximumDiscount === null ? null : Number(r.maximumDiscount),
      usedCount: r.usedCount,
      usageLimit: r.usageLimit,
      perUserLimit: r.perUserLimit,
      endAt: r.endAt,
      discountGiven: r.couponCode!.redemptions.reduce((s, x) => s + Number(x.amount), 0),
    }))
    .sort((a, b) => Number(b.status === "PENDING_APPROVAL") - Number(a.status === "PENDING_APPROVAL"));
  return { rows, total };
}

const shopStatusSchema = z.object({ ruleId: idSchema, status: z.enum(["ACTIVE", "PAUSED"]) });

/** Pause a shop's coupon (it stops at once), or switch one Peace Nursery paused back on. */
export async function setShopCouponStatus(input: { ruleId: string; status: "ACTIVE" | "PAUSED" }) {
  const session = await requirePermission("coupon", "update");
  const data = parseOrThrow(shopStatusSchema, input);
  const won = await prisma.commerceRule.updateMany({
    where: { id: data.ruleId, ownerOutletId: { not: null }, type: "COUPON_RULE", status: { in: ["ACTIVE", "PAUSED"] } },
    data: { status: data.status, updatedBy: session.user!.id! },
  });
  if (won.count === 0) throw new UserError("Coupon not found");
  await recordAudit({
    action: data.status === "PAUSED" ? "SHOP_COUPON_PAUSED_BY_ADMIN" : "SHOP_COUPON_RESUMED_BY_ADMIN",
    resource: "commerce_rule",
    resourceId: data.ruleId,
  });
  invalidateRules(data.ruleId);
  revalidatePath("/admin/coupons");
}

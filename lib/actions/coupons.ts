"use server";

import { prisma } from "@/lib/prisma";
import { can, requirePermission } from "@/lib/auth-guard";
import { invalidateRules } from "@/lib/cache/invalidate";
import { ADMIN_ITEMS_PER_PAGE, isHighRiskRule } from "@/lib/constants";
import { pageSlice, parseOrThrow } from "@/lib/validation";
import { simpleCouponRule, simpleCouponSchema, type SimpleCouponInput } from "@/lib/coupon-rule";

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
    throw new Error("That code is taken. Try another.");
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

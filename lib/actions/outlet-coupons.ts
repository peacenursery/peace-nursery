"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireOutlet } from "@/lib/outlet-guard";
import { recordAudit } from "@/lib/audit";
import { idSchema, parseOrThrow } from "@/lib/validation";
import { simpleCouponRule, simpleCouponSchema, type SimpleCouponInput } from "@/lib/coupon-rule";

/**
 * A partner's own coupons. They discount only the shop's own products (the
 * coupon engine, lib/commerce/coupon.ts, scopes them by ownerOutletId), and
 * the shop funds the discount: settlement takes each line's share off its
 * wallet as a SHOP_COUPON line. Owners and managers (`outlet_coupon:manage`).
 *
 * A shop coupon is an ordinary COUPON_RULE + CouponCode, so redemption,
 * usage limits and the per-customer limit work exactly as for Peace
 * Nursery's own.
 */

/** `paging` loads one page (skip/take); without it, every coupon. */
export async function getOutletCoupons(slug: string, paging?: { skip: number; take: number }) {
  const access = await requireOutlet(slug, "outlet_coupon", "manage");
  const rules = await prisma.commerceRule.findMany({
    where: { ownerOutletId: access.outlet.id, type: "COUPON_RULE" },
    include: { couponCode: { include: { redemptions: { select: { amount: true } } } } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    // A server action: paging comes from the client, so it's clamped.
    ...(paging && {
      skip: Math.max(0, Math.trunc(Number(paging.skip)) || 0),
      take: Math.min(100, Math.max(1, Math.trunc(Number(paging.take)) || 1)),
    }),
  });
  return rules.map((r) => ({
    id: r.id,
    code: r.couponCode?.code ?? "",
    status: r.status,
    action: r.actions as { type: string; value: number },
    conditions: r.conditions as { rules?: Array<{ value: number }> },
    maximumDiscount: r.maximumDiscount === null ? null : Number(r.maximumDiscount),
    usageLimit: r.usageLimit,
    perUserLimit: r.perUserLimit,
    usedCount: r.usedCount,
    endAt: r.endAt,
    description: r.description,
    discountGiven: (r.couponCode?.redemptions ?? []).reduce((s, x) => s + Number(x.amount), 0),
  }));
}

export async function createOutletCoupon(slug: string, input: SimpleCouponInput) {
  const access = await requireOutlet(slug, "outlet_coupon", "manage");
  const data = parseOrThrow(simpleCouponSchema, input);
  if (access.outlet.type !== "PARTNER") throw new Error("Peace Nursery's own outlets use Peace Nursery's coupons");
  if (access.outlet.status !== "ACTIVE") throw new Error("Your shop has to be live to run coupons");
  if (await prisma.couponCode.findUnique({ where: { code: data.code } })) {
    throw new Error("That code is taken. Try another.");
  }

  const rule = await prisma.commerceRule.create({
    data: {
      name: `${access.outlet.name}: ${data.code}`,
      slug: `shop-${access.outlet.slug}-${data.code.toLowerCase()}`.slice(0, 120),
      description: data.description ?? `${data.type === "PERCENT" ? `${data.value}%` : `₹${data.value}`} off ${access.outlet.name}'s products`,
      ...simpleCouponRule(data),
      // A shop hands out its own codes; the cart never lists them.
      visibility: "COUPON_REQUIRED",
      status: "ACTIVE",
      ownerOutletId: access.outlet.id,
      createdBy: access.userId,
      couponCode: { create: { code: data.code } },
    },
  });
  await recordAudit({
    action: "OUTLET_COUPON_CREATED",
    resource: "commerce_rule",
    resourceId: rule.id,
    newData: { outletId: access.outlet.id, ...data },
  });
  revalidatePath(`/outlet/${slug}/coupons`);
  return rule.id;
}

const statusSchema = z.object({ ruleId: idSchema, status: z.enum(["ACTIVE", "PAUSED"]) });

/** Pause a coupon (it stops working at once) or switch it back on. */
export async function setOutletCouponStatus(slug: string, input: { ruleId: string; status: "ACTIVE" | "PAUSED" }) {
  const access = await requireOutlet(slug, "outlet_coupon", "manage");
  const data = parseOrThrow(statusSchema, input);
  const won = await prisma.commerceRule.updateMany({
    where: { id: data.ruleId, ownerOutletId: access.outlet.id, type: "COUPON_RULE" },
    data: { status: data.status, updatedBy: access.userId },
  });
  if (won.count === 0) throw new Error("Coupon not found");
  await recordAudit({
    action: data.status === "PAUSED" ? "OUTLET_COUPON_PAUSED" : "OUTLET_COUPON_RESUMED",
    resource: "commerce_rule",
    resourceId: data.ruleId,
    newData: { outletId: access.outlet.id },
  });
  revalidatePath(`/outlet/${slug}/coupons`);
}

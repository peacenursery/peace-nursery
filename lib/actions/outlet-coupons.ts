"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireOutlet } from "@/lib/outlet-guard";
import { recordAudit } from "@/lib/audit";
import { idSchema, optionalTextSchema, parseOrThrow } from "@/lib/validation";
import { toPaise } from "@/lib/commerce/money";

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

const createSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9_-]{3,20}$/, "Use 3–20 letters, numbers, - or _"),
    type: z.enum(["PERCENT", "FLAT"]),
    /** Percent (1–90) or rupees off. */
    value: z.number().finite().positive("Enter the discount"),
    /** Rupees spent on this shop's products before it applies. */
    minOrder: z.number().finite().min(0).max(1_000_000).nullable().optional(),
    /** Cap on a percentage discount, in rupees. */
    maxDiscount: z.number().finite().positive().max(100_000).nullable().optional(),
    usageLimit: z.number().int().positive().max(1_000_000).nullable().optional(),
    perUserLimit: z.number().int().positive().max(100).nullable().optional(),
    endAt: z.string().datetime({ offset: true }).nullable().optional(),
    description: optionalTextSchema(200).optional(),
  })
  .refine((d) => d.type !== "PERCENT" || d.value <= 90, { message: "At most 90% off", path: ["value"] })
  .refine((d) => d.type !== "FLAT" || d.value <= 10_000, { message: "At most ₹10,000 off", path: ["value"] });

export async function getOutletCoupons(slug: string) {
  const access = await requireOutlet(slug, "outlet_coupon", "manage");
  const rules = await prisma.commerceRule.findMany({
    where: { ownerOutletId: access.outlet.id, type: "COUPON_RULE" },
    include: { couponCode: { include: { redemptions: { select: { amount: true } } } } },
    orderBy: { createdAt: "desc" },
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

export async function createOutletCoupon(
  slug: string,
  input: {
    code: string;
    type: "PERCENT" | "FLAT";
    value: number;
    minOrder?: number | null;
    maxDiscount?: number | null;
    usageLimit?: number | null;
    perUserLimit?: number | null;
    endAt?: string | null;
    description?: string;
  }
) {
  const access = await requireOutlet(slug, "outlet_coupon", "manage");
  const data = parseOrThrow(createSchema, input);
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
      type: "COUPON_RULE",
      status: "ACTIVE",
      visibility: "COUPON_REQUIRED",
      // cart.subtotal here means this shop's products only (lib/commerce/coupon.ts).
      conditions: data.minOrder
        ? { operator: "AND", rules: [{ field: "cart.subtotal", operator: "GREATER_THAN_OR_EQUAL", value: toPaise(data.minOrder) }] }
        : {},
      actions: { type: data.type === "PERCENT" ? "PERCENT_DISCOUNT" : "FLAT_DISCOUNT", value: data.value },
      maximumDiscount: data.type === "PERCENT" ? (data.maxDiscount ?? null) : null,
      usageLimit: data.usageLimit ?? null,
      perUserLimit: data.perUserLimit ?? 1,
      endAt: data.endAt ? new Date(data.endAt) : null,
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

"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireOutlet } from "@/lib/outlet-guard";
import { recordAudit } from "@/lib/audit";
import { idSchema, parseOrThrow, safeEnum } from "@/lib/validation";
import { simpleCouponRule, simpleCouponSchema, type SimpleCouponInput } from "@/lib/coupon-rule";
import { notifyStaff } from "@/lib/notify";
import { OUTLET_COUPON_AUTO_APPROVE_MAX_FLAT, OUTLET_COUPON_AUTO_APPROVE_MAX_PERCENT } from "@/lib/constants";
import { UserError } from "@/lib/user-error";

/**
 * A partner's own coupons. They discount only what the shop sells in the
 * cart: its own products, and the Peace Nursery products it is sending (the
 * coupon engine, lib/commerce/coupon.ts, scopes them). The shop funds the
 * discount: settlement takes each line's share off its
 * wallet as a SHOP_COUPON line. Owners and managers (`outlet_coupon:manage`).
 *
 * A shop coupon is an ordinary COUPON_RULE + CouponCode, so redemption,
 * usage limits and the per-customer limit work exactly as for Peace
 * Nursery's own.
 */

/** `paging` loads one page (skip/take); without it, every coupon. */
export async function getOutletCoupons(
  slug: string,
  paging?: { skip: number; take: number },
  sort?: { key: string; dir: string }
) {
  const access = await requireOutlet(slug, "outlet_coupon", "manage");
  // A server action: the sort comes from the client, so only known columns.
  const key = safeEnum(sort?.key, ["created", "code", "used", "ends", "status"] as const, "created");
  const dir = safeEnum(sort?.dir, ["asc", "desc"] as const, "desc");
  const rules = await prisma.commerceRule.findMany({
    where: { ownerOutletId: access.outlet.id, type: "COUPON_RULE", status: { not: "ARCHIVED" } },
    include: { couponCode: { include: { redemptions: { select: { amount: true } } } } },
    orderBy: [
      key === "code"
        ? { couponCode: { code: dir } }
        : key === "used"
          ? { usedCount: dir }
          : key === "ends"
            ? { endAt: { sort: dir, nulls: "last" } }
            : key === "status"
              ? { status: dir }
              : { createdAt: dir },
      { id: "desc" },
    ],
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
    minOrder: ((r.conditions as { rules?: Array<{ value: number }> }).rules?.[0]?.value ?? 0) / 100 || null,
    description: r.description,
    discountGiven: (r.couponCode?.redemptions ?? []).reduce((s, x) => s + Number(x.amount), 0),
  }));
}

/**
 * A big discount waits for Peace Nursery before it works: it is the shop's
 * money, but it also lowers the commission and can be a typo (90 for 9).
 */
function needsApproval(data: { type: "PERCENT" | "FLAT"; value: number }) {
  return data.type === "PERCENT"
    ? data.value > OUTLET_COUPON_AUTO_APPROVE_MAX_PERCENT
    : data.value > OUTLET_COUPON_AUTO_APPROVE_MAX_FLAT;
}

async function askToApprove(outletName: string, code: string, actorId: string) {
  await notifyStaff(
    "outlet:update",
    {
      type: "APPROVAL",
      title: `${outletName} wants to run a big coupon`,
      message: `${code} waits for approval before customers can use it.`,
      link: "/admin/approvals?kind=coupon",
      actions: [{ label: "Review", href: "/admin/approvals?kind=coupon" }],
    },
    actorId
  );
}

export async function createOutletCoupon(slug: string, input: SimpleCouponInput) {
  const access = await requireOutlet(slug, "outlet_coupon", "manage");
  const data = parseOrThrow(simpleCouponSchema, input);
  if (access.outlet.type !== "PARTNER") throw new UserError("Peace Nursery's own outlets use Peace Nursery's coupons");
  if (access.outlet.status !== "ACTIVE") throw new UserError("Your shop has to be live to run coupons");
  if (await prisma.couponCode.findUnique({ where: { code: data.code } })) {
    throw new UserError("That code is taken. Try another.");
  }

  const rule = await prisma.commerceRule.create({
    data: {
      name: `${access.outlet.name}: ${data.code}`,
      slug: `shop-${access.outlet.slug}-${data.code.toLowerCase()}`.slice(0, 120),
      description: data.description ?? `${data.type === "PERCENT" ? `${data.value}%` : `₹${data.value}`} off ${access.outlet.name}'s products`,
      ...simpleCouponRule(data),
      // A shop hands out its own codes; the cart never lists them.
      visibility: "COUPON_REQUIRED",
      status: needsApproval(data) ? "PENDING_APPROVAL" : "ACTIVE",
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
  if (rule.status === "PENDING_APPROVAL") await askToApprove(access.outlet.name, data.code, access.userId);
  revalidatePath(`/outlet/${slug}/coupons`);
  revalidatePath("/admin/approvals");
  return { id: rule.id, live: rule.status === "ACTIVE" };
}

/**
 * Change a coupon. Before anyone has used it everything but the code can
 * change (and a big discount goes back for approval). Once used, only the
 * end date, the limits and the note can: a customer may be holding it.
 */
export async function updateOutletCoupon(slug: string, ruleId: string, input: SimpleCouponInput) {
  const access = await requireOutlet(slug, "outlet_coupon", "manage");
  const id = parseOrThrow(idSchema, ruleId);
  const rule = await prisma.commerceRule.findFirst({
    where: { id, ownerOutletId: access.outlet.id, type: "COUPON_RULE", status: { not: "ARCHIVED" } },
    include: { couponCode: { select: { code: true } } },
  });
  if (!rule?.couponCode) throw new UserError("Coupon not found");
  const data = parseOrThrow(simpleCouponSchema, { ...input, code: rule.couponCode.code });
  const full = simpleCouponRule(data);

  const statusChange = needsApproval(data)
    ? { status: "PENDING_APPROVAL" }
    : rule.status === "PENDING_APPROVAL" || rule.status === "REJECTED"
      ? { status: "ACTIVE" }
      : {};
  const update =
    rule.usedCount === 0
      ? { ...full, visibility: "COUPON_REQUIRED", description: data.description ?? rule.description, ...statusChange }
      : { endAt: full.endAt, usageLimit: full.usageLimit, perUserLimit: full.perUserLimit, description: data.description ?? rule.description };
  await prisma.commerceRule.update({ where: { id: rule.id }, data: { ...update, updatedBy: access.userId } });
  await recordAudit({
    action: "OUTLET_COUPON_UPDATED",
    resource: "commerce_rule",
    resourceId: rule.id,
    newData: { outletId: access.outlet.id, ...data, limitedEdit: rule.usedCount > 0 },
  });
  if (rule.usedCount === 0 && needsApproval(data)) await askToApprove(access.outlet.name, rule.couponCode.code, access.userId);
  revalidatePath(`/outlet/${slug}/coupons`);
  revalidatePath(`/outlet/${slug}/coupons/${rule.couponCode.code}`);
  revalidatePath("/admin/approvals");
  return { limited: rule.usedCount > 0 };
}

/** Delete an unused coupon; one already used is archived so its sales stay on record. */
export async function deleteOutletCoupon(slug: string, ruleId: string) {
  const access = await requireOutlet(slug, "outlet_coupon", "manage");
  const id = parseOrThrow(idSchema, ruleId);
  const rule = await prisma.commerceRule.findFirst({
    where: { id, ownerOutletId: access.outlet.id, type: "COUPON_RULE" },
    select: { id: true, usedCount: true, couponCode: { select: { _count: { select: { redemptions: true } } } } },
  });
  if (!rule) throw new UserError("Coupon not found");
  const used = rule.usedCount > 0 || (rule.couponCode?._count.redemptions ?? 0) > 0;
  if (used) {
    await prisma.commerceRule.update({ where: { id: rule.id }, data: { status: "ARCHIVED", updatedBy: access.userId } });
  } else {
    await prisma.commerceRule.delete({ where: { id: rule.id } });
  }
  await recordAudit({
    action: used ? "OUTLET_COUPON_ARCHIVED" : "OUTLET_COUPON_DELETED",
    resource: "commerce_rule",
    resourceId: rule.id,
    newData: { outletId: access.outlet.id },
  });
  revalidatePath(`/outlet/${slug}/coupons`);
  return { archived: used };
}

const statusSchema = z.object({ ruleId: idSchema, status: z.enum(["ACTIVE", "PAUSED"]) });

/** Pause a coupon (it stops working at once) or switch it back on. */
export async function setOutletCouponStatus(slug: string, input: { ruleId: string; status: "ACTIVE" | "PAUSED" }) {
  const access = await requireOutlet(slug, "outlet_coupon", "manage");
  const data = parseOrThrow(statusSchema, input);
  // Only between live and paused: a coupon waiting for (or refused)
  // approval can't be switched on from here.
  const won = await prisma.commerceRule.updateMany({
    where: { id: data.ruleId, ownerOutletId: access.outlet.id, type: "COUPON_RULE", status: { in: ["ACTIVE", "PAUSED"] } },
    data: { status: data.status, updatedBy: access.userId },
  });
  if (won.count === 0) throw new UserError("Coupon not found");
  await recordAudit({
    action: data.status === "PAUSED" ? "OUTLET_COUPON_PAUSED" : "OUTLET_COUPON_RESUMED",
    resource: "commerce_rule",
    resourceId: data.ruleId,
    newData: { outletId: access.outlet.id },
  });
  revalidatePath(`/outlet/${slug}/coupons`);
}

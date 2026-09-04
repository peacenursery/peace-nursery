import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import type {
  CommerceContext,
  CouponResult,
  AppliedRule,
  RuleAction,
  ConditionGroup,
  RuleWithScopes,
} from "./types";
import { evaluateConditions } from "./evaluator";
import { matchesScope } from "./loader";
import { applyPercentage, applyFlat, toPaise, clampNonNegative } from "./money";

/**
 * Validate a coupon code against the current commerce context.
 * Supports both new CommerceRule-based coupons and legacy Coupon model.
 */
export async function validateCoupon(
  code: string,
  context: CommerceContext,
  subtotalPaise: number
): Promise<CouponResult> {
  const normalizedCode = code.trim().toUpperCase();

  // Try new CommerceRule-based coupon first
  const couponCode = await prisma.couponCode.findUnique({
    where: { code: normalizedCode },
    include: {
      rule: { include: { scopes: true } },
      redemptions: true,
    },
  });

  if (couponCode) {
    return validateRuleBasedCoupon(couponCode, context, subtotalPaise);
  }

  // Fallback to legacy Coupon model
  const legacyCoupon = await prisma.coupon.findUnique({
    where: { code: normalizedCode },
  });

  if (legacyCoupon) {
    return validateLegacyCoupon(legacyCoupon, context, subtotalPaise);
  }

  return { valid: false, discount: 0, error: "Coupon not found" };
}

async function validateRuleBasedCoupon(
  couponCode: {
    id: string;
    code: string;
    rule: RuleWithScopes;
    redemptions: Array<{ userId: string }>;
  },
  context: CommerceContext,
  subtotalPaise: number
): Promise<CouponResult> {
  const rule = couponCode.rule;

  if (rule.status !== "ACTIVE") {
    return { valid: false, discount: 0, error: "Coupon is not active" };
  }

  const now = context.dateTime;
  if (rule.startAt && now < rule.startAt) {
    return { valid: false, discount: 0, error: "Coupon is not yet active" };
  }
  if (rule.endAt && now > rule.endAt) {
    return { valid: false, discount: 0, error: "Coupon has expired" };
  }

  if (rule.usageLimit !== null && rule.usedCount >= rule.usageLimit) {
    return { valid: false, discount: 0, error: "Coupon usage limit reached" };
  }

  if (rule.perUserLimit !== null && context.user) {
    const userRedemptions = couponCode.redemptions.filter(
      (r) => r.userId === context.user!.id
    ).length;
    if (userRedemptions >= rule.perUserLimit) {
      return { valid: false, discount: 0, error: "You've already used this coupon" };
    }
  }

  if (
    rule.commerceMode &&
    rule.commerceMode !== "BOTH" &&
    rule.commerceMode !== context.commerceMode
  ) {
    return {
      valid: false,
      discount: 0,
      error: `This coupon is only valid for ${rule.commerceMode} commerce`,
    };
  }

  if (!matchesScope(rule, context)) {
    return { valid: false, discount: 0, error: "Coupon is not valid for your cart" };
  }

  const conditions = rule.conditions as unknown as ConditionGroup;
  if (!evaluateConditions(conditions, context)) {
    return { valid: false, discount: 0, error: "Cart does not meet coupon requirements" };
  }

  const action = rule.actions as unknown as RuleAction;
  const maxPaise = rule.maximumDiscount
    ? toPaise(Number(rule.maximumDiscount))
    : undefined;
  let discount = 0;

  switch (action.type) {
    case "PERCENT_DISCOUNT":
      discount = applyPercentage(subtotalPaise, action.value, maxPaise);
      break;
    case "FLAT_DISCOUNT":
      discount = applyFlat(subtotalPaise, toPaise(action.value));
      break;
    case "FREE_DELIVERY":
      discount = 0;
      break;
    default:
      break;
  }

  const appliedRule: AppliedRule = {
    ruleId: rule.id,
    ruleName: rule.name,
    ruleType: "COUPON_RULE",
    action,
    discountAmount: discount,
    reason: rule.description || rule.name,
  };

  return {
    valid: true,
    discount,
    couponCode: couponCode.code,
    appliedRule,
  };
}

function validateLegacyCoupon(
  coupon: {
    id: string;
    code: string;
    type: string;
    value: unknown;
    minCartValue: unknown;
    maxDiscount: unknown;
    commerceMode: string | null;
    usageLimit: number | null;
    usedCount: number;
    isActive: boolean;
    startDate: Date | null;
    endDate: Date | null;
  },
  context: CommerceContext,
  subtotalPaise: number
): CouponResult {
  if (!coupon.isActive) return { valid: false, discount: 0, error: "Coupon is inactive" };

  const now = context.dateTime;
  if (coupon.startDate && now < coupon.startDate) {
    return { valid: false, discount: 0, error: "Coupon is not yet active" };
  }
  if (coupon.endDate && now > coupon.endDate) {
    return { valid: false, discount: 0, error: "Coupon has expired" };
  }
  if (coupon.usageLimit && coupon.usedCount >= coupon.usageLimit) {
    return { valid: false, discount: 0, error: "Coupon usage limit reached" };
  }

  if (
    coupon.commerceMode &&
    coupon.commerceMode !== "BOTH" &&
    coupon.commerceMode !== context.commerceMode
  ) {
    return {
      valid: false,
      discount: 0,
      error: `This coupon is only valid for ${coupon.commerceMode} commerce`,
    };
  }

  const minCart = coupon.minCartValue ? toPaise(Number(coupon.minCartValue)) : 0;
  if (subtotalPaise < minCart) {
    return {
      valid: false,
      discount: 0,
      error: `Minimum cart value ₹${Number(coupon.minCartValue)}`,
    };
  }

  const maxPaise = coupon.maxDiscount
    ? toPaise(Number(coupon.maxDiscount))
    : undefined;
  let discount = 0;
  const value = Number(coupon.value);

  if (coupon.type === "PERCENTAGE") {
    discount = applyPercentage(subtotalPaise, value, maxPaise);
  } else if (coupon.type === "FLAT") {
    discount = applyFlat(subtotalPaise, toPaise(value));
  }

  const appliedRule: AppliedRule = {
    ruleId: coupon.id,
    ruleName: `Coupon ${coupon.code}`,
    ruleType: "COUPON_RULE",
    action: {
      type: coupon.type === "PERCENTAGE" ? "PERCENT_DISCOUNT" : "FLAT_DISCOUNT",
      value,
    },
    discountAmount: discount,
    reason: `Coupon ${coupon.code}`,
  };

  return { valid: true, discount, couponCode: coupon.code, appliedRule };
}

/**
 * Get eligible coupons for the current context.
 */
export async function getEligibleCoupons(
  context: CommerceContext,
  subtotalPaise: number
): Promise<{
  eligible: Array<{ code: string; description: string; discount: number }>;
  ineligible: Array<{ code: string; reason: string }>;
}> {
  const eligible: Array<{ code: string; description: string; discount: number }> = [];
  const ineligible: Array<{ code: string; reason: string }> = [];

  const couponCodes = await prisma.couponCode.findMany({
    include: {
      rule: {
        include: { scopes: true },
      },
      redemptions: true,
    },
    where: {
      rule: {
        status: "ACTIVE",
        type: "COUPON_RULE",
        visibility: { not: "HIDDEN" },
      },
    },
  });

  for (const cc of couponCodes) {
    const result = await validateRuleBasedCoupon(cc, context, subtotalPaise);
    if (result.valid) {
      eligible.push({
        code: cc.code,
        description: cc.rule.description || cc.rule.name,
        discount: result.discount,
      });
    } else {
      ineligible.push({ code: cc.code, reason: result.error || "Not eligible" });
    }
  }

  return { eligible, ineligible };
}

/**
 * Record a coupon redemption with race-condition protection. Runs INSIDE
 * the caller's transaction (same pattern as reserveOrderInventory in
 * lib/inventory-reservation.ts) so that a redemption failure — usage limit
 * or per-user limit reached — rolls back the order and its inventory
 * reservation together instead of stranding a PENDING order that already
 * holds stock (see docs on commit 4dd6b87 / d9dd54c). This function no
 * longer opens its own `prisma.$transaction`; the caller must pass its
 * transaction client.
 *
 * Usage limit: enforced with a conditional `updateMany` — the WHERE carries
 * the limit condition (same pattern as lib/inventory-reservation.ts), so the
 * check-then-increment is one atomic UPDATE under concurrent transactions.
 * A zero affected-count means another transaction claimed the last slot
 * first; that's treated as "limit reached", not silently ignored.
 *
 * Per-user limit: a unique constraint on (couponCodeId, userId) would be a
 * cleaner fit for this pattern, but perUserLimit is not always 1 (seed data
 * has coupons with perUserLimit: 2), so a single-row uniqueness constraint
 * would wrongly block a user's legitimate second redemption. Instead we take
 * a Postgres advisory lock scoped to (couponCodeId, userId) for the
 * transaction's lifetime, which serializes concurrent redemption attempts by
 * the same user for the same coupon so the count check below can't race.
 *
 * Lock ordering / deadlock note: this always runs AFTER
 * reserveOrderInventory within createOrder's transaction, and the advisory
 * lock key (couponCodeId + userId) never overlaps the inventory rows'
 * (variantId + fulfilmentLocationId) or the CommerceRule row locked here, so
 * there is no resource acquired in reverse order across concurrent
 * transactions — both always take inventory rows first, then the coupon's
 * advisory lock/CommerceRule row, in that order.
 */
export async function redeemCoupon(
  tx: Prisma.TransactionClient,
  couponCodeStr: string,
  userId: string,
  orderId: string,
  amountPaise: number
): Promise<void> {
  const normalizedCode = couponCodeStr.trim().toUpperCase();

  const couponCode = await tx.couponCode.findUnique({
    where: { code: normalizedCode },
    include: { rule: true },
  });

  if (couponCode) {
    const rule = couponCode.rule;

    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${couponCode.id} || ':' || ${userId}))`;

    if (rule.perUserLimit !== null) {
      const priorRedemptions = await tx.couponRedemption.count({
        where: { couponCodeId: couponCode.id, userId },
      });
      if (priorRedemptions >= rule.perUserLimit) {
        throw new Error("You've already used this coupon");
      }
    }

    const result = await tx.commerceRule.updateMany({
      where: {
        id: rule.id,
        OR: [{ usageLimit: null }, { usedCount: { lt: rule.usageLimit ?? 0 } }],
      },
      data: { usedCount: { increment: 1 } },
    });
    if (result.count === 0) {
      throw new Error("Coupon usage limit reached");
    }

    await tx.couponRedemption.create({
      data: {
        couponCodeId: couponCode.id,
        userId,
        orderId,
        amount: amountPaise / 100,
      },
    });
  } else {
    const legacyCoupon = await tx.coupon.findUnique({
      where: { code: normalizedCode },
    });
    if (legacyCoupon) {
      const legacyResult = await tx.coupon.updateMany({
        where: {
          id: legacyCoupon.id,
          OR: [{ usageLimit: null }, { usedCount: { lt: legacyCoupon.usageLimit ?? 0 } }],
        },
        data: { usedCount: { increment: 1 } },
      });
      if (legacyResult.count === 0) {
        throw new Error("Coupon usage limit reached");
      }
    }
  }
}

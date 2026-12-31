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
import { applyPercentage, applyFlat, toPaise } from "./money";
import { UserError } from "@/lib/user-error";

/**
 * Validate a coupon code against the current commerce context.
 * Coupons are CommerceRule-backed only — a code is a CouponCode row
 * pointing at a COUPON_RULE. There is no other coupon store.
 */
export async function validateCoupon(
  code: string,
  context: CommerceContext,
  subtotalPaise: number,
  /** Each line's value after item promotions, in paise, by variantId. Needed for a shop's coupon. */
  lineTotals?: Map<string, number>
): Promise<CouponResult> {
  const normalizedCode = code.trim().toUpperCase();

  const couponCode = await prisma.couponCode.findUnique({
    where: { code: normalizedCode },
    include: {
      rule: { include: { scopes: true } },
      redemptions: true,
    },
  });

  if (!couponCode) {
    return { valid: false, discount: 0, error: "That code isn't valid. Check it and try again." };
  }

  return validateRuleBasedCoupon(couponCode, context, subtotalPaise, lineTotals);
}

/**
 * Spread a discount over lines in proportion to their value; the rounding
 * remainder goes to the largest line, so the parts add up exactly.
 */
function splitOver(discountPaise: number, lines: Array<{ variantId: string; paise: number }>): Record<string, number> {
  const out: Record<string, number> = {};
  const base = lines.reduce((s, l) => s + l.paise, 0);
  if (discountPaise <= 0 || base <= 0) return out;
  let given = 0;
  for (const l of lines) {
    out[l.variantId] = Math.floor((discountPaise * l.paise) / base);
    given += out[l.variantId];
  }
  const largest = lines.reduce((a, b) => (b.paise > a.paise ? b : a));
  out[largest.variantId] += discountPaise - given;
  return out;
}

async function validateRuleBasedCoupon(
  couponCode: {
    id: string;
    code: string;
    rule: RuleWithScopes;
    redemptions: Array<{ userId: string }>;
  },
  context: CommerceContext,
  subtotalPaise: number,
  lineTotals?: Map<string, number>
): Promise<CouponResult> {
  const rule = couponCode.rule;
  const ownerOutletId = (rule as { ownerOutletId?: string | null }).ownerOutletId ?? null;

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

  // A shop's coupon counts only what that shop sells in this cart: its own
  // products, and Peace Nursery products the router has it sending (known
  // once there's an address: context.deliveryGroups). Its minimum, its
  // percentage and its cap all apply to those lines, and the shop funds it.
  let shopLines: Array<{ variantId: string; paise: number }> = [];
  if (ownerOutletId) {
    const owner = await prisma.outlet.findUnique({ where: { id: ownerOutletId }, select: { status: true } });
    if (owner?.status !== "ACTIVE") {
      return { valid: false, discount: 0, error: "That shop isn't taking orders right now, so its coupon can't be used." };
    }
    const sentByShop = new Set(
      (context.deliveryGroups ?? []).filter((g) => g.key === ownerOutletId).flatMap((g) => g.variantIds)
    );
    shopLines = context.cart.items
      .filter((i) => (i.kind === "OUTLET" && i.ownerOutletId === ownerOutletId) || sentByShop.has(i.variantId))
      .map((i) => ({ variantId: i.variantId, paise: lineTotals?.get(i.variantId) ?? i.basePrice * i.quantity }));
    const shopBase = shopLines.reduce((s, l) => s + l.paise, 0);
    if (shopBase <= 0) {
      return {
        valid: false,
        discount: 0,
        error: context.deliveryGroups
          ? "This coupon is only for what that shop sends you. Add something from it to use it."
          : "This coupon is only for that shop's products. Add one, or pick your address at checkout to see what else it covers.",
      };
    }
    subtotalPaise = Math.min(subtotalPaise, shopBase);
    context = { ...context, cart: { ...context.cart, subtotal: subtotalPaise } };
  }


  if (!matchesScope(rule, context)) {
    return { valid: false, discount: 0, error: "Coupon is not valid for your cart" };
  }

  const conditions = rule.conditions as unknown as ConditionGroup;
  if (!evaluateConditions(conditions, context)) {
    // The common case, a minimum spend, said in numbers the shopper can act on.
    const min = conditions?.rules?.find(
      (r) => "field" in r && r.field === "cart.subtotal" && r.operator === "GREATER_THAN_OR_EQUAL"
    ) as { value?: number } | undefined;
    if (typeof min?.value === "number" && subtotalPaise < min.value) {
      const need = `₹${Math.ceil(min.value / 100).toLocaleString("en-IN")}`;
      return {
        valid: false,
        discount: 0,
        error: ownerOutletId
          ? `Spend ${need} or more on that shop's products to use this coupon.`
          : `Spend ${need} or more to use this coupon.`,
      };
    }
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
    ...(ownerOutletId ? { outletId: ownerOutletId, lineDiscounts: splitOver(discount, shopLines) } : {}),
  };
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
        // A shop hands out its own codes; Peace Nursery doesn't advertise them.
        ownerOutletId: null,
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
 * (variantId + outletId) or the CommerceRule row locked here, so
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

  // Fail closed. The caller only reaches here with a code that validateCoupon
  // accepted moments earlier, so an unknown code means the discount on the
  // order has no coupon behind it — roll the order back rather than commit a
  // discount nothing can be redeemed against.
  if (!couponCode) {
    throw new UserError("Coupon not found");
  }

  const rule = couponCode.rule;

  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${couponCode.id} || ':' || ${userId}))`;

  if (rule.perUserLimit !== null) {
    const priorRedemptions = await tx.couponRedemption.count({
      where: { couponCodeId: couponCode.id, userId },
    });
    if (priorRedemptions >= rule.perUserLimit) {
      throw new UserError("You've already used this coupon");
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
    throw new UserError("Coupon usage limit reached");
  }

  await tx.couponRedemption.create({
    data: {
      couponCodeId: couponCode.id,
      userId,
      orderId,
      amount: amountPaise / 100,
    },
  });
}

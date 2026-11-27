import type {
  CommerceContext,
  CheckoutResult,
  AppliedRule,
  RejectedRule,
  ItemPricingResult,
} from "./types";
import { calculateCartPrices } from "./pricing";
import { evaluatePromotions } from "./promotion";
import { validateCoupon } from "./coupon";
import { calculateDelivery } from "./delivery";
import { loadCandidateRules } from "./loader";
import { clampNonNegative, toRupees } from "./money";
import {
  getPointsBalance,
  maxRedeemablePoints,
  resolveRedemption,
} from "@/lib/loyalty";

/**
 * The single authoritative checkout calculation pipeline.
 * Used by: cart display, checkout page, order creation.
 *
 * Pipeline:
 * 1. Calculate item prices (PricingEngine per variant)
 * 2. Calculate subtotal
 * 3. Apply product/item promotions (PromotionEngine)
 * 4. Apply cart-level promotions
 * 5. Validate and apply coupon (CouponEngine)
 * 6. Calculate delivery fee (DeliveryFeeEngine)
 * 7. Apply free-delivery promotions
 * 8. Calculate tax (placeholder)
 * 9. Calculate grand total
 * 10. Return full CheckoutResult with applied rules
 */
export async function calculateCheckout(
  context: CommerceContext
): Promise<CheckoutResult> {
  const allApplied: AppliedRule[] = [];
  const allRejected: RejectedRule[] = [];

  // Everything the pipeline reads from the database that does not depend on an
  // earlier step is requested up front, together: the three rule sets and the
  // customer's points balance. They were loaded one after another as each step
  // was reached (and the price rules once per cart line), which made the
  // quote a chain of round trips. The steps below still run in order — only
  // the reads move.
  const [priceRules, promotionRules, deliveryRules, loadedPointsBalance] =
    await Promise.all([
      loadCandidateRules("PRICE_RULE", context),
      loadCandidateRules("PROMOTION_RULE", context),
      loadCandidateRules("DELIVERY_RULE", context),
      context.user ? getPointsBalance(context.user.id) : Promise.resolve(0),
    ]);

  // Step 1-2: Calculate item prices + subtotal
  const pricingResult = await calculateCartPrices(context, priceRules);
  allApplied.push(...pricingResult.appliedRules);
  allRejected.push(...pricingResult.rejectedRules);

  let subtotal = pricingResult.subtotal;

  // Step 3-4: Evaluate promotions (item-level + cart-level)
  const promotionResult = await evaluatePromotions(
    { ...context, cart: { ...context.cart, subtotal } },
    pricingResult.items.map((item) => {
      const cartItem = context.cart.items.find(
        (ci) => ci.variantId === item.variantId
      )!;
      return {
        variantId: item.variantId,
        productId: cartItem.productId,
        categoryIds: cartItem.categoryIds,
        collectionIds: cartItem.collectionIds,
        sku: cartItem.sku,
        effectivePricePaise: item.effectivePrice,
        quantity: item.quantity,
      };
    }),
    promotionRules
  );
  allApplied.push(...promotionResult.appliedRules);
  allRejected.push(...promotionResult.rejectedRules);

  const totalItemPromotionDiscount = promotionResult.itemDiscounts.reduce(
    (sum, d) => sum + d.discount,
    0
  );
  const promotionDiscount = totalItemPromotionDiscount + promotionResult.cartDiscount;
  subtotal = clampNonNegative(subtotal - promotionDiscount);

  // Each line's value after its item promotions. A shop's own coupon is
  // worked out on its lines only; delivery groups share the goods by it too.
  const lineTotals = new Map(
    pricingResult.items.map((item) => {
      const promo = promotionResult.itemDiscounts
        .filter((d) => d.variantId === item.variantId)
        .reduce((sum, d) => sum + d.discount, 0);
      return [item.variantId, clampNonNegative(item.effectivePrice * item.quantity - promo)];
    })
  );

  // Step 5: Coupons. At most one of Peace Nursery's and one per shop. Shop
  // coupons go first (each on its own lines); Peace Nursery's then applies
  // to what's left, so the two never discount the same rupee twice.
  let couponDiscount = 0;
  let couponCode: string | undefined;
  let couponOutletId: string | undefined;
  let couponLineDiscounts: Record<string, number> | undefined;
  const shopCouponCodes: string[] = [];
  const couponsApplied: NonNullable<CheckoutResult["couponsApplied"]> = [];

  const codes = [...new Set([context.couponCode, ...(context.couponCodes ?? [])]
    .filter((c): c is string => !!c && c.trim() !== "")
    .map((c) => c.trim().toUpperCase()))].slice(0, 5);
  const reject = (code: string, reason: string) =>
    allRejected.push({ ruleId: "", ruleName: `Coupon ${code}`, ruleType: "COUPON_RULE", reason });

  const firstPass = await Promise.all(
    codes.map(async (code) => ({
      code,
      result: await validateCoupon(code, { ...context, cart: { ...context.cart, subtotal } }, subtotal, lineTotals),
    }))
  );
  const remaining = new Map(lineTotals);
  let platformCandidate: string | undefined;
  for (const { code, result } of firstPass) {
    if (!result.valid) {
      reject(code, result.error || "Invalid coupon");
    } else if (result.outletId) {
      if (shopCouponCodes.length && couponsApplied.some((c) => c.outletId === result.outletId)) {
        reject(code, "One coupon per shop");
        continue;
      }
      shopCouponCodes.push(result.couponCode ?? code);
      couponsApplied.push({ code: result.couponCode ?? code, discount: result.discount, outletId: result.outletId });
      couponDiscount += result.discount;
      couponOutletId ??= result.outletId;
      couponLineDiscounts ??= {};
      for (const [variantId, d] of Object.entries(result.lineDiscounts ?? {})) {
        couponLineDiscounts[variantId] = (couponLineDiscounts[variantId] ?? 0) + d;
        remaining.set(variantId, clampNonNegative((remaining.get(variantId) ?? 0) - d));
      }
      if (result.appliedRule) allApplied.push(result.appliedRule);
    } else if (platformCandidate) {
      reject(code, "One Peace Nursery coupon per order");
    } else {
      platformCandidate = code;
    }
  }
  if (platformCandidate) {
    // Re-checked on what the shop coupons left: its minimum and percentage
    // apply to the amount still to pay.
    const left = clampNonNegative(subtotal - couponDiscount);
    const result = await validateCoupon(platformCandidate, { ...context, cart: { ...context.cart, subtotal: left } }, left, remaining);
    if (result.valid) {
      couponDiscount += result.discount;
      couponCode = result.couponCode;
      couponsApplied.push({ code: result.couponCode ?? platformCandidate, discount: result.discount });
      if (result.appliedRule) allApplied.push(result.appliedRule);
    } else {
      reject(platformCandidate, result.error || "Invalid coupon");
    }
  }
  // Display and older readers: the order's one code is Peace Nursery's, or
  // the shop's when that's all there is.
  couponCode ??= shopCouponCodes[0];

  const afterCouponSubtotal = clampNonNegative(subtotal - couponDiscount);

  // Step 5b: Peace Points.
  //
  // Applied after the coupon and before delivery, on the goods subtotal only:
  // points buy plants, they do not buy delivery. The requested amount is a
  // request — resolveRedemption re-checks it against the live ledger and the
  // cap, so a client asking to spend points it does not have gets nothing.
  let pointsRedeemed = 0;
  let pointsDiscount = 0;
  let pointsBalance = 0;
  let maxPoints = 0;

  if (context.user) {
    pointsBalance = loadedPointsBalance;
    maxPoints = maxRedeemablePoints(pointsBalance, afterCouponSubtotal);

    if (context.redeemPoints && context.redeemPoints > 0) {
      const resolved = await resolveRedemption(
        context.user.id,
        context.redeemPoints,
        afterCouponSubtotal
      );
      pointsRedeemed = resolved.points;
      pointsDiscount = resolved.discountPaise;
    }
  }

  const afterPointsSubtotal = clampNonNegative(
    afterCouponSubtotal - pointsDiscount
  );

  // Step 6-7: Calculate delivery fee.
  //
  // Measured against the pre-points subtotal on purpose. A free-delivery
  // threshold rewards how much of a cart the customer committed to, and
  // paying part of it with points should not push them back below the line
  // and cost them the free delivery they had a moment earlier.
  //
  // With delivery groups, each delivery is measured on its own goods — the
  // lines it carries, after item promotions, with its share of cart-level
  // discounts and the coupon — against its own outlet's rules. One group
  // measures exactly what the whole cart did.
  const groups = context.deliveryGroups ?? [];
  let groupResults: Array<{ key: string; result: Awaited<ReturnType<typeof calculateDelivery>> }> | null =
    null;
  if (groups.length > 0) {
    const goods = [...lineTotals.values()].reduce((a, b) => a + b, 0);
    const share = goods > 0 ? afterCouponSubtotal / goods : 0;
    groupResults = await Promise.all(
      groups.map(async (group) => {
        const items = context.cart.items.filter((i) => group.variantIds.includes(i.variantId));
        const groupSubtotal = Math.round(
          group.variantIds.reduce((sum, id) => sum + (lineTotals.get(id) ?? 0), 0) * share
        );
        const result = await calculateDelivery(
          {
            ...context,
            location: { ...context.location, outletId: group.outletId },
            cart: {
              items,
              subtotal: groupSubtotal,
              totalQuantity: items.reduce((sum, i) => sum + i.quantity, 0),
            },
          },
          groupSubtotal,
          deliveryRules
        );
        return { key: group.key, result };
      })
    );
  }

  const deliveryResult = groupResults
    ? {
        finalDeliveryFee: groupResults.reduce((sum, g) => sum + g.result.finalDeliveryFee, 0),
        deliveryDiscount: groupResults.reduce((sum, g) => sum + g.result.deliveryDiscount, 0),
        appliedRules: groupResults.flatMap((g) => g.result.appliedRules),
        rejectedRules: groupResults.flatMap((g) => g.result.rejectedRules),
        // A cart-wide "₹X more for free delivery" only makes sense for one delivery.
        freeDeliveryThreshold:
          groupResults.length === 1 ? groupResults[0].result.freeDeliveryThreshold : undefined,
        amountToFreeDelivery:
          groupResults.length === 1 ? groupResults[0].result.amountToFreeDelivery : undefined,
      }
    : await calculateDelivery(
        { ...context, cart: { ...context.cart, subtotal: afterCouponSubtotal } },
        afterCouponSubtotal,
        deliveryRules
      );
  allApplied.push(...deliveryResult.appliedRules);
  allRejected.push(...deliveryResult.rejectedRules);

  let finalDeliveryFee = deliveryResult.finalDeliveryFee;
  if (promotionResult.freeDelivery) {
    finalDeliveryFee = 0;
  }
  const deliveries = groupResults?.map((g) => ({
    key: g.key,
    fee: promotionResult.freeDelivery ? 0 : g.result.finalDeliveryFee,
    freeDeliveryThreshold: g.result.freeDeliveryThreshold,
    amountToFreeDelivery: g.result.amountToFreeDelivery,
  }));

  // Step 8: Tax (placeholder -- India typically inclusive or 0 for plants)
  const tax = 0;

  // Step 9: Grand total
  const grandTotal = clampNonNegative(afterPointsSubtotal + finalDeliveryFee + tax);

  // Build items result
  const items: ItemPricingResult[] = pricingResult.items.map((item) => {
    const itemPromoDiscount = promotionResult.itemDiscounts
      .filter((d) => d.variantId === item.variantId)
      .reduce((sum, d) => sum + d.discount, 0);

    const adjustedEffective = clampNonNegative(
      item.effectivePrice * item.quantity - itemPromoDiscount
    );

    return {
      variantId: item.variantId,
      basePrice: item.basePrice,
      effectivePrice: item.effectivePrice,
      discount: item.discount + Math.round(itemPromoDiscount / item.quantity),
      quantity: item.quantity,
      lineTotal: adjustedEffective,
      appliedRules: item.appliedRules,
    };
  });

  return {
    currency: "INR",
    items,
    subtotal: pricingResult.subtotal,
    promotionDiscount,
    couponDiscount,
    pointsRedeemed,
    pointsDiscount,
    maxRedeemablePoints: maxPoints,
    pointsBalance,
    // The amount actually charged (post SET/ADD/FREE delivery rules and
    // free-delivery promotions) — what's added into grandTotal below, and
    // what cart/checkout display and order records must agree on. The
    // pre-rule number lives only in deliveryDiscount's derivation.
    deliveryFee: finalDeliveryFee,
    deliveryDiscount: deliveryResult.deliveryDiscount + (promotionResult.freeDelivery ? deliveryResult.finalDeliveryFee : 0),
    tax,
    grandTotal,
    freeDelivery: finalDeliveryFee === 0,
    freeDeliveryThreshold: deliveryResult.freeDeliveryThreshold,
    amountToFreeDelivery: deliveryResult.amountToFreeDelivery,
    deliveries,
    appliedRules: allApplied,
    rejectedRules: allRejected,
    couponCode,
    couponOutletId,
    couponLineDiscounts,
    shopCouponCodes,
    couponsApplied,
  };
}

/**
 * Helper to convert a CheckoutResult from paise to rupees for API/UI consumption.
 */
export function checkoutResultToRupees(result: CheckoutResult): CheckoutResult {
  return {
    ...result,
    subtotal: toRupees(result.subtotal),
    promotionDiscount: toRupees(result.promotionDiscount),
    couponDiscount: toRupees(result.couponDiscount),
    // pointsRedeemed, maxRedeemablePoints and pointsBalance are counts, not
    // money — they must NOT be divided by 100 on the way to the UI.
    pointsDiscount: toRupees(result.pointsDiscount),
    deliveryFee: toRupees(result.deliveryFee),
    deliveryDiscount: toRupees(result.deliveryDiscount),
    tax: toRupees(result.tax),
    grandTotal: toRupees(result.grandTotal),
    freeDeliveryThreshold: result.freeDeliveryThreshold
      ? toRupees(result.freeDeliveryThreshold)
      : undefined,
    amountToFreeDelivery: result.amountToFreeDelivery
      ? toRupees(result.amountToFreeDelivery)
      : undefined,
    deliveries: result.deliveries?.map((d) => ({
      ...d,
      fee: toRupees(d.fee),
      freeDeliveryThreshold:
        d.freeDeliveryThreshold !== undefined ? toRupees(d.freeDeliveryThreshold) : undefined,
      amountToFreeDelivery:
        d.amountToFreeDelivery !== undefined ? toRupees(d.amountToFreeDelivery) : undefined,
    })),
    items: result.items.map((item) => ({
      ...item,
      basePrice: toRupees(item.basePrice),
      effectivePrice: toRupees(item.effectivePrice),
      discount: toRupees(item.discount),
      lineTotal: toRupees(item.lineTotal),
      appliedRules: item.appliedRules.map((r) => ({
        ...r,
        discountAmount: toRupees(r.discountAmount),
      })),
    })),
    appliedRules: result.appliedRules.map((r) => ({
      ...r,
      discountAmount: toRupees(r.discountAmount),
    })),
  };
}

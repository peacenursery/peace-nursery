import type {
  CommerceContext,
  PricingResult,
  CartItemContext,
  AppliedRule,
  RejectedRule,
} from "./types";
import { loadCandidateRules } from "./loader";
import { resolveItemRules } from "./resolver";
import { decimalToPaise, clampNonNegative, toPaise } from "./money";

/**
 * Calculate the effective price for a single variant, applying all matching
 * PRICE_RULE entries in priority order with stacking/conflict resolution.
 */
export async function calculatePrice(
  item: CartItemContext,
  context: CommerceContext
): Promise<PricingResult & { rejectedRules: RejectedRule[] }> {
  let basePricePaise = item.basePrice;

  if (context.commerceMode === "QUICK" && item.quickPrice) {
    basePricePaise = item.quickPrice;
  }

  const candidates = await loadCandidateRules("PRICE_RULE", context);

  const { applied, rejected } = resolveItemRules(candidates, context, {
    productId: item.productId,
    variantId: item.variantId,
    categoryIds: item.categoryIds,
    collectionIds: item.collectionIds,
    sku: item.sku,
    pricePaise: basePricePaise,
  });

  let effectivePrice = basePricePaise;
  for (const rule of applied) {
    if (
      rule.action.type === "SET_PRICE" ||
      rule.action.type === "SET_DELIVERY_FEE"
    ) {
      effectivePrice = toPaise(rule.action.value);
    } else {
      effectivePrice -= rule.discountAmount;
    }
  }

  effectivePrice = clampNonNegative(effectivePrice);
  const discount = clampNonNegative(basePricePaise - effectivePrice);

  return {
    variantId: item.variantId,
    basePrice: basePricePaise,
    effectivePrice,
    discount,
    appliedRules: applied,
    rejectedRules: rejected,
  };
}

/**
 * Calculate prices for all items in a cart.
 */
export async function calculateCartPrices(
  context: CommerceContext
): Promise<{
  items: Array<PricingResult & { quantity: number; lineTotal: number }>;
  subtotal: number;
  appliedRules: AppliedRule[];
  rejectedRules: RejectedRule[];
}> {
  const allApplied: AppliedRule[] = [];
  const allRejected: RejectedRule[] = [];
  let subtotal = 0;

  const items = await Promise.all(
    context.cart.items.map(async (item) => {
      const result = await calculatePrice(item, context);
      allApplied.push(...result.appliedRules);
      allRejected.push(...result.rejectedRules);
      const lineTotal = result.effectivePrice * item.quantity;
      subtotal += lineTotal;
      return {
        ...result,
        quantity: item.quantity,
        lineTotal,
      };
    })
  );

  return { items, subtotal, appliedRules: allApplied, rejectedRules: allRejected };
}

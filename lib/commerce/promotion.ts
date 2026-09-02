import type {
  CommerceContext,
  PromotionResult,
  AppliedRule,
  RejectedRule,
  RuleAction,
  ConditionGroup,
} from "./types";
import { loadCandidateRules } from "./loader";
import { matchesScope } from "./loader";
import { evaluateConditions, evaluateItemConditions } from "./evaluator";
import { applyPercentage, applyFlat, toPaise, clampNonNegative } from "./money";
import type { RuleWithScopes } from "./types";

/**
 * Evaluate all PROMOTION_RULE entries and return item-level + cart-level discounts.
 */
export async function evaluatePromotions(
  context: CommerceContext,
  itemPrices: Array<{
    variantId: string;
    productId: string;
    categoryIds: string[];
    collectionIds: string[];
    sku: string;
    effectivePricePaise: number;
    quantity: number;
  }>
): Promise<PromotionResult & { rejectedRules: RejectedRule[] }> {
  const candidates = await loadCandidateRules("PROMOTION_RULE", context);

  const itemDiscounts: PromotionResult["itemDiscounts"] = [];
  const appliedRules: AppliedRule[] = [];
  const rejectedRules: RejectedRule[] = [];
  let cartDiscount = 0;
  let freeDelivery = false;

  const itemScoped: RuleWithScopes[] = [];
  const cartScoped: RuleWithScopes[] = [];

  for (const rule of candidates) {
    const hasItemScope = rule.scopes.some((s: { scopeType: string }) =>
      ["PRODUCT", "VARIANT", "CATEGORY", "COLLECTION"].includes(s.scopeType)
    );
    if (hasItemScope) {
      itemScoped.push(rule);
    } else {
      cartScoped.push(rule);
    }
  }

  // Item-level promotions
  let itemStopped = false;
  for (const rule of itemScoped) {
    if (itemStopped) {
      rejectedRules.push({
        ruleId: rule.id,
        ruleName: rule.name,
        ruleType: "PROMOTION_RULE",
        reason: "Stopped by higher-priority item promotion",
      });
      continue;
    }

    const conditions = rule.conditions as unknown as ConditionGroup;
    const action = rule.actions as unknown as RuleAction;

    for (const item of itemPrices) {
      if (
        !matchesScope(rule, context, {
          productId: item.productId,
          variantId: item.variantId,
          categoryIds: item.categoryIds,
          collectionIds: item.collectionIds,
        })
      ) {
        continue;
      }

      if (
        conditions?.rules?.length > 0 &&
        !evaluateItemConditions(conditions, context, {
          productId: item.productId,
          variantId: item.variantId,
          categoryIds: item.categoryIds,
          collectionIds: item.collectionIds,
          sku: item.sku,
        })
      ) {
        continue;
      }

      const maxPaise = rule.maximumDiscount
        ? toPaise(Number(rule.maximumDiscount))
        : undefined;
      const lineTotalPaise = item.effectivePricePaise * item.quantity;
      let discount = 0;

      switch (action.type) {
        case "PERCENT_DISCOUNT":
          discount = applyPercentage(lineTotalPaise, action.value, maxPaise);
          break;
        case "FLAT_DISCOUNT":
          discount = applyFlat(lineTotalPaise, toPaise(action.value));
          break;
        case "FIXED_PRICE":
          discount = clampNonNegative(
            lineTotalPaise - toPaise(action.value) * item.quantity
          );
          break;
        default:
          break;
      }

      if (discount > 0) {
        const applied: AppliedRule = {
          ruleId: rule.id,
          ruleName: rule.name,
          ruleType: "PROMOTION_RULE",
          action,
          discountAmount: discount,
          reason: rule.description || rule.name,
        };
        itemDiscounts.push({ variantId: item.variantId, discount, appliedRule: applied });
        appliedRules.push(applied);
      }
    }

    if (rule.stackingStrategy === "OVERRIDE" || rule.stackingStrategy === "STOP") {
      itemStopped = true;
    }
  }

  // Cart-level promotions
  let cartStopped = false;
  for (const rule of cartScoped) {
    if (cartStopped) {
      rejectedRules.push({
        ruleId: rule.id,
        ruleName: rule.name,
        ruleType: "PROMOTION_RULE",
        reason: "Stopped by higher-priority cart promotion",
      });
      continue;
    }

    if (!matchesScope(rule, context)) {
      rejectedRules.push({
        ruleId: rule.id,
        ruleName: rule.name,
        ruleType: "PROMOTION_RULE",
        reason: "Scope does not match",
      });
      continue;
    }

    const conditions = rule.conditions as unknown as ConditionGroup;
    if (conditions?.rules?.length > 0 && !evaluateConditions(conditions, context)) {
      rejectedRules.push({
        ruleId: rule.id,
        ruleName: rule.name,
        ruleType: "PROMOTION_RULE",
        reason: "Cart conditions not met",
      });
      continue;
    }

    const action = rule.actions as unknown as RuleAction;
    const maxPaise = rule.maximumDiscount
      ? toPaise(Number(rule.maximumDiscount))
      : undefined;
    let discount = 0;

    switch (action.type) {
      case "PERCENT_DISCOUNT":
        discount = applyPercentage(context.cart.subtotal, action.value, maxPaise);
        break;
      case "FLAT_DISCOUNT":
        discount = applyFlat(context.cart.subtotal, toPaise(action.value));
        break;
      case "FREE_DELIVERY":
        freeDelivery = true;
        break;
      default:
        break;
    }

    if (discount > 0 || freeDelivery) {
      const applied: AppliedRule = {
        ruleId: rule.id,
        ruleName: rule.name,
        ruleType: "PROMOTION_RULE",
        action,
        discountAmount: discount,
        reason: rule.description || rule.name,
      };
      cartDiscount += discount;
      appliedRules.push(applied);
    }

    if (rule.stackingStrategy === "OVERRIDE" || rule.stackingStrategy === "STOP") {
      cartStopped = true;
    }
  }

  return {
    itemDiscounts,
    cartDiscount,
    freeDelivery,
    appliedRules,
    rejectedRules,
  };
}

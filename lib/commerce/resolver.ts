import type {
  RuleWithScopes,
  RuleAction,
  AppliedRule,
  RejectedRule,
  CommerceContext,
  ConditionGroup,
  StackingStrategy,
  RuleType,
} from "./types";
import { evaluateConditions, evaluateItemConditions } from "./evaluator";
import { matchesScope } from "./loader";
import { applyPercentage, applyFlat, toPaise, roundPaise } from "./money";

export interface ResolvedRules {
  applied: AppliedRule[];
  rejected: RejectedRule[];
}

/**
 * Evaluate a set of candidate rules against a context, resolve conflicts,
 * and return the list of rules that should be applied.
 */
export function resolveRules(
  candidates: RuleWithScopes[],
  context: CommerceContext,
  targetAmountPaise: number
): ResolvedRules {
  const applied: AppliedRule[] = [];
  const rejected: RejectedRule[] = [];
  let stopped = false;

  for (const rule of candidates) {
    if (stopped) {
      rejected.push({
        ruleId: rule.id,
        ruleName: rule.name,
        ruleType: rule.type as RuleType,
        reason: "Stopped by higher-priority rule",
      });
      continue;
    }

    if (!matchesScope(rule, context)) {
      rejected.push({
        ruleId: rule.id,
        ruleName: rule.name,
        ruleType: rule.type as RuleType,
        reason: "Scope does not match",
      });
      continue;
    }

    const conditions = rule.conditions as unknown as ConditionGroup;
    if (conditions?.rules?.length > 0 && !evaluateConditions(conditions, context)) {
      rejected.push({
        ruleId: rule.id,
        ruleName: rule.name,
        ruleType: rule.type as RuleType,
        reason: "Conditions not met",
      });
      continue;
    }

    const action = rule.actions as unknown as RuleAction;
    const discountAmount = calculateDiscount(action, targetAmountPaise, rule.maximumDiscount);

    applied.push({
      ruleId: rule.id,
      ruleName: rule.name,
      ruleType: rule.type as RuleType,
      action,
      discountAmount,
      reason: rule.description || rule.name,
    });

    const strategy = rule.stackingStrategy as StackingStrategy;
    if (strategy === "OVERRIDE" || strategy === "STOP") {
      stopped = true;
    }
  }

  return { applied, rejected };
}

/**
 * Evaluate rules per cart item. Used for item-level pricing and promotions.
 */
export function resolveItemRules(
  candidates: RuleWithScopes[],
  context: CommerceContext,
  item: {
    productId: string;
    variantId: string;
    categoryIds: string[];
    collectionIds: string[];
    sku: string;
    pricePaise: number;
  }
): ResolvedRules {
  const applied: AppliedRule[] = [];
  const rejected: RejectedRule[] = [];
  let stopped = false;

  for (const rule of candidates) {
    if (stopped) {
      rejected.push({
        ruleId: rule.id,
        ruleName: rule.name,
        ruleType: rule.type as RuleType,
        reason: "Stopped by higher-priority rule",
      });
      continue;
    }

    if (
      !matchesScope(rule, context, {
        productId: item.productId,
        variantId: item.variantId,
        categoryIds: item.categoryIds,
        collectionIds: item.collectionIds,
      })
    ) {
      rejected.push({
        ruleId: rule.id,
        ruleName: rule.name,
        ruleType: rule.type as RuleType,
        reason: "Scope does not match item",
      });
      continue;
    }

    const conditions = rule.conditions as unknown as ConditionGroup;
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
      rejected.push({
        ruleId: rule.id,
        ruleName: rule.name,
        ruleType: rule.type as RuleType,
        reason: "Item conditions not met",
      });
      continue;
    }

    const action = rule.actions as unknown as RuleAction;
    const discountAmount = calculateDiscount(action, item.pricePaise, rule.maximumDiscount);

    applied.push({
      ruleId: rule.id,
      ruleName: rule.name,
      ruleType: rule.type as RuleType,
      action,
      discountAmount,
      reason: rule.description || rule.name,
    });

    const strategy = rule.stackingStrategy as StackingStrategy;
    if (strategy === "OVERRIDE" || strategy === "STOP") {
      stopped = true;
    }
  }

  return { applied, rejected };
}

function calculateDiscount(
  action: RuleAction,
  targetPaise: number,
  maximumDiscount: unknown
): number {
  const maxPaise = maximumDiscount ? toPaise(Number(maximumDiscount)) : undefined;

  switch (action.type) {
    case "PERCENT_DISCOUNT":
    case "PERCENT_PRICE_DISCOUNT":
      return applyPercentage(targetPaise, action.value, maxPaise);

    case "FLAT_DISCOUNT":
    case "FLAT_PRICE_DISCOUNT":
      return applyFlat(targetPaise, toPaise(action.value));

    case "SET_PRICE": {
      const newPrice = toPaise(action.value);
      return roundPaise(Math.max(0, targetPaise - newPrice));
    }

    case "ADJUST_PRICE":
      return roundPaise(toPaise(action.value));

    case "FREE_DELIVERY":
    case "REMOVE_DELIVERY_FEE":
      return targetPaise;

    case "SET_DELIVERY_FEE":
      return roundPaise(Math.max(0, targetPaise - toPaise(action.value)));

    default:
      return 0;
  }
}

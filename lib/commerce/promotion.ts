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

type EligibleItem = {
  variantId: string;
  productId: string;
  categoryIds: string[];
  collectionIds: string[];
  sku: string;
  effectivePricePaise: number;
  quantity: number;
};

type CrossItemDiscount = {
  variantId: string;
  discount: number;
  appliedRule: AppliedRule;
};

/**
 * Promotions whose value depends on the whole matching set rather than a
 * single line.
 *
 * BUY_X_GET_Y — for every (buy + get) eligible units, the `get` CHEAPEST
 *   units are free. Cheapest-free is the convention shoppers expect and the
 *   one that cannot be gamed by ordering expensive items first.
 * FREE_ITEM — the `get` cheapest eligible units are free outright, with no
 *   purchase threshold beyond the rule's own scope and conditions.
 * BUNDLE_PRICE — when EVERY product the rule is scoped to is present, the
 *   combined price of those lines becomes `value`. If any bundle member is
 *   missing, nothing applies: a partial bundle is not a bundle.
 */
function evaluateCrossItemAction(
  rule: RuleWithScopes,
  action: RuleAction,
  eligible: EligibleItem[]
): CrossItemDiscount[] {
  if (eligible.length === 0) return [];

  const describe = (discount: number): AppliedRule => ({
    ruleId: rule.id,
    ruleName: rule.name,
    ruleType: "PROMOTION_RULE",
    action,
    discountAmount: discount,
    reason: rule.description || rule.name,
  });

  const maxPaise = rule.maximumDiscount
    ? toPaise(Number(rule.maximumDiscount))
    : undefined;

  if (action.type === "BUNDLE_PRICE") {
    // Bundle membership is the rule's PRODUCT scopes. Without explicit
    // product scopes there is no bundle to check for, so the rule does
    // nothing rather than silently discounting whatever happens to match.
    const bundleProductIds = rule.scopes
      .filter((s) => !s.isExclusion && s.scopeType === "PRODUCT")
      .map((s) => s.scopeId);
    if (bundleProductIds.length === 0) return [];

    const present = new Set(eligible.map((i) => i.productId));
    const complete = bundleProductIds.every((id) => present.has(id));
    if (!complete) return [];

    const members = eligible.filter((i) => bundleProductIds.includes(i.productId));
    // One bundle at a time: how many complete sets the cart can form.
    const sets = Math.min(...bundleProductIds.map((id) =>
      members
        .filter((m) => m.productId === id)
        .reduce((sum, m) => sum + m.quantity, 0)
    ));
    if (sets < 1) return [];

    const bundleUnitPaise = members.reduce((sum, m) => {
      // One unit of each member makes one bundle.
      const perUnit = m.effectivePricePaise;
      return sum + perUnit;
    }, 0);

    const targetPaise = toPaise(action.value) * sets;
    let discount = clampNonNegative(bundleUnitPaise * sets - targetPaise);
    if (maxPaise !== undefined) discount = Math.min(discount, maxPaise);
    if (discount <= 0) return [];

    // Attribute to the most expensive member so the saving is visible against
    // the line a shopper is most likely to be looking at.
    const anchor = members.reduce((a, b) =>
      b.effectivePricePaise > a.effectivePricePaise ? b : a
    );
    return [{ variantId: anchor.variantId, discount, appliedRule: describe(discount) }];
  }

  // BUY_X_GET_Y / FREE_ITEM: expand to unit-level prices so "cheapest free"
  // is exact even when one variant appears several times.
  const units: Array<{ variantId: string; price: number }> = [];
  for (const item of eligible) {
    for (let i = 0; i < item.quantity; i += 1) {
      units.push({ variantId: item.variantId, price: item.effectivePricePaise });
    }
  }

  const getQty = Math.max(0, action.getQuantity ?? 0);
  if (getQty === 0) return [];

  let freeUnitCount: number;
  if (action.type === "BUY_X_GET_Y") {
    const buyQty = Math.max(0, action.buyQuantity ?? 0);
    const groupSize = buyQty + getQty;
    if (groupSize === 0) return [];
    freeUnitCount = Math.floor(units.length / groupSize) * getQty;
  } else {
    freeUnitCount = Math.min(getQty, units.length);
  }

  if (freeUnitCount <= 0) return [];

  const cheapestFirst = [...units].sort((a, b) => a.price - b.price);
  const freeUnits = cheapestFirst.slice(0, freeUnitCount);

  // Group the free units back per variant so each line carries its own share.
  const byVariant = new Map<string, number>();
  for (const unit of freeUnits) {
    byVariant.set(unit.variantId, (byVariant.get(unit.variantId) ?? 0) + unit.price);
  }

  let running = 0;
  const results: CrossItemDiscount[] = [];
  for (const [variantId, rawDiscount] of byVariant) {
    let discount = rawDiscount;
    if (maxPaise !== undefined) {
      // Spread a cap across lines rather than applying it per line, which
      // would multiply the cap by the number of variants involved.
      discount = Math.min(discount, Math.max(0, maxPaise - running));
    }
    if (discount <= 0) continue;
    running += discount;
    results.push({ variantId, discount, appliedRule: describe(discount) });
  }

  return results;
}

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
  }>,
  /** PROMOTION_RULE candidates already loaded for this context, if the caller has them. */
  preloadedCandidates?: RuleWithScopes[]
): Promise<PromotionResult & { rejectedRules: RejectedRule[] }> {
  const candidates =
    preloadedCandidates ?? (await loadCandidateRules("PROMOTION_RULE", context));

  const itemDiscounts: PromotionResult["itemDiscounts"] = [];
  const appliedRules: AppliedRule[] = [];
  const rejectedRules: RejectedRule[] = [];
  let cartDiscount = 0;
  let freeDelivery = false;

  const itemScoped: RuleWithScopes[] = [];
  const cartScoped: RuleWithScopes[] = [];

  for (const rule of candidates) {
    const actionType = (rule.actions as unknown as RuleAction).type;

    // These act on units, not on a cart total, so they belong on the item path
    // no matter how the rule is scoped. "Buy any 2, get 1" is a legitimate
    // store-wide promotion, and routing it by scope alone sent it to the
    // cart-level handler, which has no idea what a free unit is — the rule
    // then applied nothing at all.
    const isUnitAction =
      actionType === "BUY_X_GET_Y" ||
      actionType === "FREE_ITEM" ||
      actionType === "BUNDLE_PRICE";

    const hasItemScope = rule.scopes.some((s: { scopeType: string }) =>
      ["PRODUCT", "VARIANT", "CATEGORY", "COLLECTION"].includes(s.scopeType)
    );

    if (isUnitAction || hasItemScope) {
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

    // BUY_X_GET_Y, FREE_ITEM and BUNDLE_PRICE reason across the whole set of
    // matching lines rather than one at a time — "buy 2 get 1 on plant care"
    // spans different products, and a bundle is by definition several items.
    // They were declared in the action types and implemented nowhere, so an
    // admin could author one in the rule builder and it would silently do
    // nothing.
    if (
      action.type === "BUY_X_GET_Y" ||
      action.type === "FREE_ITEM" ||
      action.type === "BUNDLE_PRICE"
    ) {
      const eligible = itemPrices.filter(
        (item) =>
          matchesScope(rule, context, {
            productId: item.productId,
            variantId: item.variantId,
            categoryIds: item.categoryIds,
            collectionIds: item.collectionIds,
          }) &&
          evaluateItemConditions(conditions, context, {
            productId: item.productId,
            variantId: item.variantId,
            categoryIds: item.categoryIds,
            collectionIds: item.collectionIds,
            sku: item.sku,
          })
      );

      const crossItem = evaluateCrossItemAction(rule, action, eligible);
      for (const result of crossItem) {
        itemDiscounts.push(result);
        appliedRules.push(result.appliedRule);
      }

      if (
        crossItem.length > 0 &&
        (rule.stackingStrategy === "OVERRIDE" || rule.stackingStrategy === "STOP")
      ) {
        itemStopped = true;
      }
      continue;
    }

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
    if (!evaluateConditions(conditions, context)) {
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

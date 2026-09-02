import type {
  CommerceContext,
  DeliveryResult,
  AppliedRule,
  RejectedRule,
} from "./types";
import { loadCandidateRules } from "./loader";
import { resolveRules } from "./resolver";
import { toPaise, clampNonNegative } from "./money";

const DEFAULT_DELIVERY_FEE_PAISE = toPaise(49);

/**
 * Calculate the delivery fee for the current cart + context.
 * Evaluates all DELIVERY_RULE entries and applies free-delivery thresholds.
 */
export async function calculateDelivery(
  context: CommerceContext,
  subtotalPaise: number
): Promise<DeliveryResult & { rejectedRules: RejectedRule[] }> {
  let baseDeliveryFee = DEFAULT_DELIVERY_FEE_PAISE;
  const allApplied: AppliedRule[] = [];
  const allRejected: RejectedRule[] = [];

  const candidates = await loadCandidateRules("DELIVERY_RULE", context);

  const { applied, rejected } = resolveRules(candidates, context, baseDeliveryFee);
  allRejected.push(...rejected);

  let finalFee = baseDeliveryFee;
  let freeDelivery = false;
  let freeDeliveryThreshold: number | undefined;
  let amountToFreeDelivery: number | undefined;

  for (const rule of applied) {
    allApplied.push(rule);

    switch (rule.action.type) {
      case "SET_DELIVERY_FEE":
        finalFee = toPaise(rule.action.value);
        break;
      case "ADD_DELIVERY_FEE":
        finalFee += toPaise(rule.action.value);
        break;
      case "FREE_DELIVERY":
      case "REMOVE_DELIVERY_FEE":
        finalFee = 0;
        freeDelivery = true;
        break;
      default:
        finalFee -= rule.discountAmount;
        break;
    }
  }

  finalFee = clampNonNegative(finalFee);

  if (!freeDelivery) {
    const thresholdRule = candidates.find((r) => {
      const action = r.actions as { type: string; value?: number };
      return (
        (action.type === "FREE_DELIVERY" || action.type === "REMOVE_DELIVERY_FEE") &&
        !applied.some((a) => a.ruleId === r.id)
      );
    });

    if (thresholdRule) {
      const conditions = thresholdRule.conditions as {
        rules?: Array<{ field: string; value: unknown }>;
      };
      const subtotalCondition = conditions?.rules?.find(
        (c) => "field" in c && (c.field === "cart.subtotal" || c.field === "cart.total")
      );
      if (subtotalCondition) {
        const threshold = toPaise(Number(subtotalCondition.value));
        freeDeliveryThreshold = threshold;
        if (subtotalPaise < threshold) {
          amountToFreeDelivery = threshold - subtotalPaise;
        }
      }
    }
  }

  const deliveryDiscount = clampNonNegative(baseDeliveryFee - finalFee);

  return {
    baseDeliveryFee,
    finalDeliveryFee: finalFee,
    freeDelivery: finalFee === 0,
    deliveryDiscount,
    appliedRules: allApplied,
    rejectedRules: allRejected,
    freeDeliveryThreshold,
    amountToFreeDelivery,
  };
}

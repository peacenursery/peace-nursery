import type {
  CommerceContext,
  DeliveryResult,
  AppliedRule,
  RejectedRule,
  ConditionGroup,
  RuleWithScopes,
} from "./types";
import { loadCandidateRules, matchesScope } from "./loader";
import { resolveRules } from "./resolver";
import { evaluateConditions } from "./evaluator";
import { toPaise, clampNonNegative } from "./money";

/** Last-resort fee when no global DELIVERY_RULE exists. Logged when hit. */
const FALLBACK_DELIVERY_FEE_PAISE = toPaise(49);

/**
 * The base fee before any rule fires: an ACTIVE, unscoped SET_DELIVERY_FEE
 * rule acts as the configurable global default. Picked from the same
 * candidate pool `calculateDelivery` uses for everything else, so an
 * EXPIRED (endAt passed), scheduled-out, or condition-gated rule can never
 * keep setting the base fee — schedule/status/conditions all apply here too.
 */
function resolveBaseDeliveryFee(
  context: CommerceContext,
  candidates: RuleWithScopes[]
): number {
  const eligible = candidates.filter((rule) => {
    if (rule.scopes.length > 0) return false; // global default must be unscoped
    const action = rule.actions as { type?: string } | undefined;
    if (action?.type !== "SET_DELIVERY_FEE") return false;
    if (!matchesScope(rule, context)) return false;
    const conditions = rule.conditions as unknown as ConditionGroup;
    return evaluateConditions(conditions, context);
  });

  // Highest priority first, same convention as loadCandidateRules; break ties
  // deterministically on id rather than leaving the pick unspecified.
  eligible.sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });

  const globalRule = eligible[0];
  const action = globalRule?.actions as { type?: string; value?: number } | undefined;
  if (action?.type === "SET_DELIVERY_FEE" && typeof action.value === "number") {
    return toPaise(action.value);
  }

  console.warn(
    "[delivery] no global DELIVERY_RULE found — falling back to the built-in default fee"
  );
  return FALLBACK_DELIVERY_FEE_PAISE;
}

/**
 * Calculate the delivery fee for the current cart + context.
 * Evaluates all DELIVERY_RULE entries and applies free-delivery thresholds.
 */
export async function calculateDelivery(
  context: CommerceContext,
  subtotalPaise: number,
  /** DELIVERY_RULE candidates already loaded for this context, if the caller has them. */
  preloadedCandidates?: RuleWithScopes[]
): Promise<DeliveryResult & { rejectedRules: RejectedRule[] }> {
  const allApplied: AppliedRule[] = [];
  const allRejected: RejectedRule[] = [];

  const candidates =
    preloadedCandidates ?? (await loadCandidateRules("DELIVERY_RULE", context));
  const baseDeliveryFee = resolveBaseDeliveryFee(context, candidates);

  const { applied, rejected } = resolveRules(candidates, context, baseDeliveryFee);
  allRejected.push(...rejected);

  let finalFee = baseDeliveryFee;
  let freeDelivery = false;
  let freeDeliveryThreshold: number | undefined;
  let amountToFreeDelivery: number | undefined;

  // `applied` is highest priority first. The first SET_DELIVERY_FEE decides
  // the fee; a later one is a lower-priority default and must not undo it —
  // letting the last one win is how the unscoped ₹99 courier fee used to
  // override every outlet's own local fee.
  let feeSet = false;
  for (const rule of applied) {
    if (rule.action.type === "SET_DELIVERY_FEE" && feeSet) continue;
    allApplied.push(rule);

    switch (rule.action.type) {
      case "SET_DELIVERY_FEE":
        finalFee = toPaise(rule.action.value);
        feeSet = true;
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

  // `freeDelivery` only tracks the FREE_DELIVERY/REMOVE_DELIVERY_FEE actions;
  // a SET_DELIVERY_FEE rule of 0 leaves it false. Check the fee itself too,
  // or the cart advertises "spend ₹X more for free delivery" on an order
  // whose delivery is already free.
  if (!freeDelivery && finalFee > 0) {
    // Only rules whose scope matches this context may set the threshold —
    // otherwise a Ranchi rule can quote its threshold to a Hazaribagh customer.
    const thresholds = candidates
      .filter((r) => !applied.some((a) => a.ruleId === r.id))
      .filter((r) => matchesScope(r, context))
      .map((r) => {
        const action = r.actions as { type?: string };
        if (action?.type !== "FREE_DELIVERY" && action?.type !== "REMOVE_DELIVERY_FEE") {
          return null;
        }
        const conditions = r.conditions as {
          rules?: Array<{ field?: string; value?: unknown }>;
        };
        const subtotalCondition = conditions?.rules?.find(
          (c) => c.field === "cart.subtotal" || c.field === "cart.total"
        );
        if (!subtotalCondition) return null;
        // cart.subtotal conditions are compared directly against ctx.cart.subtotal
        // (already paise) — the condition value is stored in paise too, not rupees.
        const threshold = Number(subtotalCondition.value);
        return Number.isFinite(threshold) ? threshold : null;
      })
      .filter((t): t is number => t !== null);

    if (thresholds.length > 0) {
      // The lowest reachable threshold is the one worth telling the customer about.
      const threshold = Math.min(...thresholds);
      freeDeliveryThreshold = threshold;
      if (subtotalPaise < threshold) {
        amountToFreeDelivery = threshold - subtotalPaise;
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

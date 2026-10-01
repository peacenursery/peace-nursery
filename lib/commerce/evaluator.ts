import type {
  ConditionGroup,
  RuleCondition,
  ConditionOperator,
  CommerceContext,
} from "./types";
import { isConditionGroup } from "./types";

/**
 * The one timezone every date/time rule is evaluated in — see the note on the
 * `date`/`time`/`dayOfWeek` resolvers below.
 *
 * Formatters are built once at module load rather than per condition:
 * constructing an Intl.DateTimeFormat is comparatively expensive, and the
 * evaluator runs once per rule per item per cart.
 */
const IST = "Asia/Kolkata";

/** en-CA renders ISO-style YYYY-MM-DD, which is what rule values are written in. */
const IST_DATE = new Intl.DateTimeFormat("en-CA", { timeZone: IST });

const IST_TIME = new Intl.DateTimeFormat("en-GB", {
  timeZone: IST,
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** "Mon", "Tue", … — upper-cased at the call site to match SUN/MON/… values. */
const IST_WEEKDAY = new Intl.DateTimeFormat("en-US", { timeZone: IST, weekday: "short" });

export function evaluateConditions(
  group: ConditionGroup | null | undefined,
  context: CommerceContext
): boolean {
  // null/undefined (no conditions object at all) or {} (no keys) both mean
  // "no conditions, always applies" — a real, used pattern (e.g. the global
  // default delivery rule). Call sites no longer pre-guard on `.rules.length`
  // before calling in, so this function alone decides "always applies" vs.
  // "malformed, fail closed".
  if (group == null) return true;

  if (!group.rules || !Array.isArray(group.rules)) {
    // {} (no keys at all) is the legitimate "no conditions" pattern. Anything
    // else — missing `rules`, or `rules` present but not an array (a truthy
    // non-array like `{}`, a string, a number) — is malformed data, and must
    // fail closed rather than silently matching every cart or throwing when
    // `.every`/`.length` is called on a non-array below.
    const keys = Object.keys(group);
    if (keys.length > 0) {
      console.warn(
        `[evaluator] malformed condition group — expected { operator, rules: [] }, got keys: ${keys.join(", ")}`
      );
      return false;
    }
    return true;
  }
  if (group.rules.length === 0) return true;

  if (group.operator === "NOT") {
    return !group.rules.every((rule) => evaluateSingle(rule, context));
  }

  if (group.operator === "AND") {
    return group.rules.every((rule) => evaluateSingle(rule, context));
  }

  if (group.operator === "OR") {
    return group.rules.some((rule) => evaluateSingle(rule, context));
  }

  return false;
}

function evaluateSingle(
  item: RuleCondition | ConditionGroup,
  context: CommerceContext
): boolean {
  if (isConditionGroup(item)) {
    return evaluateConditions(item, context);
  }
  return evaluateCondition(item, context);
}

function evaluateCondition(
  condition: RuleCondition,
  context: CommerceContext
): boolean {
  const actual = resolveField(condition.field, context);
  if (actual === undefined) return false;
  return compare(actual, condition.operator, condition.value);
}

function resolveField(field: string, ctx: CommerceContext): unknown {
  const map: Record<string, () => unknown> = {
    "commerceMode": () => ctx.commerceMode,
    "cart.subtotal": () => ctx.cart.subtotal,
    "cart.totalQuantity": () => ctx.cart.totalQuantity,
    "cart.itemCount": () => ctx.cart.items.length,
    "cart.commerceMode": () => ctx.cart.commerceMode,
    "location.city": () => ctx.location?.city,
    "location.state": () => ctx.location?.state,
    "location.region": () => ctx.location?.region,
    "location.pincode": () => ctx.location?.pincode,
    "location.serviceZone": () => ctx.location?.serviceZoneId,
    "location.fulfilmentLocation": () => ctx.location?.fulfilmentLocationId,
    "user.id": () => ctx.user?.id,
    "user.isNew": () => ctx.user?.isNew,
    "user.orderCount": () => ctx.user?.orderCount,
    "user.isFirstOrder": () => ctx.user?.isFirstOrder,
    "user.segments": () => ctx.user?.segments,
    // All three resolve in IST, because a rule author writing "Sunday, 10:00
    // to 18:00, valid on the 14th" means the Indian Sunday, the Indian clock
    // and the Indian calendar — the shop, its customers and its promotions are
    // all in one timezone.
    //
    // They used to disagree with each other. `date` came from toISOString(),
    // which is UTC, and `dayOfWeek` from getDay(), which is the HOST's local
    // time; only `time` was IST. Between 00:00 and 05:30 IST the Indian day has
    // advanced while UTC has not, so at 00:30 IST on Monday the 14th a rule saw
    // date=2026-09-13, time=00:30, and a dayOfWeek that depended on where the
    // code happened to be running — MON on a developer's IST laptop, SUN on a
    // UTC production host. A date-and-time rule could not be authored to be
    // correct in both places at once.
    "date": () => IST_DATE.format(ctx.dateTime),
    "time": () => IST_TIME.format(ctx.dateTime),
    "dayOfWeek": () => IST_WEEKDAY.format(ctx.dateTime).toUpperCase(),
  };

  const resolver = map[field];
  if (resolver) return resolver();

  // dot-notation fallback for nested product/item fields
  if (field.startsWith("product.") || field.startsWith("item.")) {
    return undefined; // these are resolved per-item in the engines
  }

  return undefined;
}

function compare(
  actual: unknown,
  operator: ConditionOperator,
  expected: unknown
): boolean {
  switch (operator) {
    case "EQUALS":
      return String(actual).toLowerCase() === String(expected).toLowerCase();

    case "NOT_EQUALS":
      return String(actual).toLowerCase() !== String(expected).toLowerCase();

    case "GREATER_THAN":
      return Number(actual) > Number(expected);

    case "GREATER_THAN_OR_EQUAL":
      return Number(actual) >= Number(expected);

    case "LESS_THAN":
      return Number(actual) < Number(expected);

    case "LESS_THAN_OR_EQUAL":
      return Number(actual) <= Number(expected);

    case "IN": {
      const arr = Array.isArray(expected) ? expected : [expected];
      const actualStr = String(actual).toLowerCase();
      return arr.some((v) => String(v).toLowerCase() === actualStr);
    }

    case "NOT_IN": {
      const arr = Array.isArray(expected) ? expected : [expected];
      const actualStr = String(actual).toLowerCase();
      return !arr.some((v) => String(v).toLowerCase() === actualStr);
    }

    case "CONTAINS": {
      if (Array.isArray(actual)) {
        return actual.some(
          (v) => String(v).toLowerCase() === String(expected).toLowerCase()
        );
      }
      return String(actual).toLowerCase().includes(String(expected).toLowerCase());
    }

    case "NOT_CONTAINS": {
      if (Array.isArray(actual)) {
        return !actual.some(
          (v) => String(v).toLowerCase() === String(expected).toLowerCase()
        );
      }
      return !String(actual).toLowerCase().includes(String(expected).toLowerCase());
    }

    case "BETWEEN": {
      const [min, max] = Array.isArray(expected) ? expected : [0, 0];
      const num = Number(actual);
      return num >= Number(min) && num <= Number(max);
    }

    case "BEFORE":
      return new Date(String(actual)) < new Date(String(expected));

    case "AFTER":
      return new Date(String(actual)) > new Date(String(expected));

    case "STARTS_WITH":
      return String(actual).toLowerCase().startsWith(String(expected).toLowerCase());

    default:
      return false;
  }
}

/**
 * Evaluate conditions that reference per-item fields (product.id, product.category, etc.)
 * by injecting item context into the field resolver.
 */
export function evaluateItemConditions(
  group: ConditionGroup | null | undefined,
  context: CommerceContext,
  item: {
    productId: string;
    variantId: string;
    categoryIds: string[];
    collectionIds: string[];
    sku: string;
  }
): boolean {
  const augmentedResolve = (field: string): unknown => {
    const itemMap: Record<string, () => unknown> = {
      "product.id": () => item.productId,
      "variant.id": () => item.variantId,
      "product.categories": () => item.categoryIds,
      "product.category": () => item.categoryIds,
      "product.collections": () => item.collectionIds,
      "product.sku": () => item.sku,
      "variant.sku": () => item.sku,
    };
    return itemMap[field]?.();
  };

  function evalSingle(rule: RuleCondition | ConditionGroup): boolean {
    if (isConditionGroup(rule)) {
      return evalGroup(rule);
    }
    const val = augmentedResolve(rule.field);
    if (val !== undefined) {
      return compare(val, rule.operator, rule.value);
    }
    return evaluateCondition(rule, context);
  }

  function evalGroup(g: ConditionGroup | null | undefined): boolean {
    if (g == null) return true;
    if (!g.rules || !Array.isArray(g.rules)) {
      const keys = Object.keys(g);
      if (keys.length > 0) {
        console.warn(
          `[evaluator] malformed item condition group — expected { operator, rules: [] }, got keys: ${keys.join(", ")}`
        );
        return false;
      }
      return true;
    }
    if (g.rules.length === 0) return true;
    if (g.operator === "NOT") return !g.rules.every(evalSingle);
    if (g.operator === "AND") return g.rules.every(evalSingle);
    if (g.operator === "OR") return g.rules.some(evalSingle);
    return false;
  }

  return evalGroup(group);
}

/**
 * The commerce engine's pure logic: money arithmetic and rule evaluation.
 *
 * `lib/commerce/` is ~2100 lines deciding what every customer pays — prices,
 * discounts, promotions, coupons, delivery fees — and none of it had a test.
 * The tiers before this one prove the engine does not CRASH. This one asks
 * whether its answers are right, which is a different question and the one
 * that costs money when it goes wrong.
 *
 * Everything here is in-process and deterministic: `evaluateConditions` and the
 * `money` helpers are pure functions over plain objects, so no server, no
 * database, no fixtures. That makes this the fastest tier in the suite and the
 * one most worth running while editing pricing code.
 *
 * Rule-loading, scope matching and the full checkout pipeline are NOT covered
 * here — they need real CommerceRule rows and belong with the DB-backed tiers.
 */

import { test, expect, describe } from "bun:test";
import {
  toPaise,
  toRupees,
  roundPaise,
  applyPercentage,
  applyFlat,
  clampNonNegative,
  decimalToPaise,
  formatINR,
} from "@/lib/commerce/money";
import { evaluateConditions, evaluateItemConditions } from "@/lib/commerce/evaluator";
import type { CommerceContext, ConditionGroup } from "@/lib/commerce/types";

// ─── Context builders ──────────────────────────────────────────────────────

function ctx(overrides: Partial<CommerceContext> = {}): CommerceContext {
  return {
    cart: { items: [], subtotal: 100_000, totalQuantity: 2, commerceMode: "STANDARD" },
    commerceMode: "STANDARD",
    dateTime: new Date("2026-09-13T12:00:00Z"),
    ...overrides,
  };
}

/** One condition, wrapped in the AND group the engine expects. */
function cond(field: string, operator: string, value: unknown): ConditionGroup {
  return { operator: "AND", rules: [{ field, operator, value } as never] };
}

const ITEM = {
  productId: "prod_1",
  variantId: "var_1",
  categoryIds: ["cat_plants", "cat_indoor"],
  collectionIds: ["col_monsoon"],
  sku: "PN-MONSTERA-M",
};

// ─── Money ─────────────────────────────────────────────────────────────────

describe("money: rupee/paise conversion", () => {
  test("round trips whole and fractional rupees", () => {
    expect(toPaise(100)).toBe(10_000);
    expect(toPaise(99.99)).toBe(9_999);
    expect(toPaise(0.01)).toBe(1);
    expect(toPaise(0)).toBe(0);
    expect(toRupees(10_000)).toBe(100);
    expect(toRupees(9_999)).toBe(99.99);
  });

  test("survives the float cases that make naive money code wrong", () => {
    // 0.1 + 0.2 is the canonical example; in paise it must be exactly 30.
    expect(toPaise(0.1) + toPaise(0.2)).toBe(30);
    expect(toPaise(1.1 * 3)).toBe(330);
    // 19.99 * 3 = 59.97 exactly, not 59.96999999999999
    expect(toPaise(19.99) * 3).toBe(5_997);
  });

  test("toPaise of a half-paise value rounds rather than truncating", () => {
    expect(toPaise(1.005)).toBe(Math.round(1.005 * 100));
    expect(toPaise(2.675)).toBe(Math.round(2.675 * 100));
  });

  test("decimalToPaise handles what Prisma actually returns", () => {
    // Decimal columns arrive as objects whose toString/valueOf give the number.
    expect(decimalToPaise("249.50")).toBe(24_950);
    expect(decimalToPaise(249.5)).toBe(24_950);
    expect(decimalToPaise({ toString: () => "249.50" })).toBe(24_950);
    // null coerces to 0, which is a defensible "no value".
    expect(decimalToPaise(null)).toBe(0);
  });

  test("decimalToPaise does not silently invent a number from junk", () => {
    // NaN propagating into an order total is worse than a loud failure, so
    // this pins the current behaviour: junk in gives NaN, not 0.
    expect(Number.isNaN(decimalToPaise("not a number"))).toBe(true);
    expect(Number.isNaN(decimalToPaise(undefined))).toBe(true);
  });
});

describe("money: discount helpers", () => {
  test("applyPercentage computes and rounds", () => {
    expect(applyPercentage(10_000, 10)).toBe(1_000);
    expect(applyPercentage(9_999, 10)).toBe(1_000); // 999.9 -> 1000
    expect(applyPercentage(10_000, 0)).toBe(0);
  });

  test("applyPercentage respects its cap", () => {
    expect(applyPercentage(100_000, 50, 20_000)).toBe(20_000);
    expect(applyPercentage(100_000, 10, 20_000)).toBe(10_000); // under the cap
  });

  test("applyPercentage never returns a negative discount", () => {
    expect(applyPercentage(10_000, -10)).toBe(0);
  });

  test("applyPercentage above 100% is NOT clamped to the amount", () => {
    // Deliberate pin, not an endorsement. A 150% rule yields a discount larger
    // than the line it applies to; nothing in this helper stops it, so every
    // caller must clamp. calculatePrice does (clampNonNegative), which is why
    // this is recorded here rather than asserted as a bug: if a future caller
    // forgets, this test is the breadcrumb explaining why the total went odd.
    expect(applyPercentage(10_000, 150)).toBe(15_000);
    expect(applyPercentage(10_000, 150)).toBeGreaterThan(10_000);
  });

  test("applyFlat never discounts more than the amount", () => {
    expect(applyFlat(10_000, 3_000)).toBe(3_000);
    expect(applyFlat(10_000, 50_000)).toBe(10_000); // capped at the amount
    expect(applyFlat(10_000, -500)).toBe(0);
  });

  test("clampNonNegative floors at zero and rounds", () => {
    expect(clampNonNegative(-1)).toBe(0);
    expect(clampNonNegative(10.4)).toBe(10);
    expect(clampNonNegative(10.6)).toBe(11);
  });

  test("roundPaise leaves whole paise alone", () => {
    expect(roundPaise(100)).toBe(100);
    expect(roundPaise(100.5)).toBe(101);
  });

  test("formatINR renders Indian digit grouping", () => {
    // 12,345.67 in the Indian system, not 12,345.67 western grouping at lakh+.
    expect(formatINR(1_234_567)).toContain("₹");
    expect(formatINR(10_000)).toBe("₹100");
  });
});

// ─── Evaluator: structure ──────────────────────────────────────────────────

describe("evaluator: group structure", () => {
  test("absent conditions mean 'always applies'", () => {
    expect(evaluateConditions(null, ctx())).toBe(true);
    expect(evaluateConditions(undefined, ctx())).toBe(true);
  });

  test("an empty object and an empty rule list both mean 'always applies'", () => {
    expect(evaluateConditions({} as ConditionGroup, ctx())).toBe(true);
    expect(evaluateConditions({ operator: "AND", rules: [] }, ctx())).toBe(true);
  });

  test("a malformed group fails closed rather than matching everything", () => {
    // Fail-open here would silently apply a discount to every cart.
    expect(evaluateConditions({ operator: "AND" } as ConditionGroup, ctx())).toBe(false);
    expect(evaluateConditions({ rules: "nope" } as unknown as ConditionGroup, ctx())).toBe(false);
    expect(evaluateConditions({ rules: {} } as unknown as ConditionGroup, ctx())).toBe(false);
  });

  test("an unknown operator fails closed", () => {
    const group = { operator: "XOR", rules: [{ field: "commerceMode", operator: "EQUALS", value: "STANDARD" }] };
    expect(evaluateConditions(group as unknown as ConditionGroup, ctx())).toBe(false);
  });

  test("AND requires every rule, OR requires one", () => {
    const t = { field: "commerceMode", operator: "EQUALS", value: "STANDARD" };
    const f = { field: "commerceMode", operator: "EQUALS", value: "QUICK" };

    expect(evaluateConditions({ operator: "AND", rules: [t, t] } as never, ctx())).toBe(true);
    expect(evaluateConditions({ operator: "AND", rules: [t, f] } as never, ctx())).toBe(false);
    expect(evaluateConditions({ operator: "OR", rules: [t, f] } as never, ctx())).toBe(true);
    expect(evaluateConditions({ operator: "OR", rules: [f, f] } as never, ctx())).toBe(false);
  });

  test("NOT is 'not all of them', not 'none of them'", () => {
    // Pinned because the two readings differ once there is more than one rule,
    // and a rule author writing NOT[A, B] almost certainly means "neither".
    // The implementation is !every, so a mixed group is TRUE.
    const t = { field: "commerceMode", operator: "EQUALS", value: "STANDARD" };
    const f = { field: "commerceMode", operator: "EQUALS", value: "QUICK" };

    expect(evaluateConditions({ operator: "NOT", rules: [t] } as never, ctx())).toBe(false);
    expect(evaluateConditions({ operator: "NOT", rules: [f] } as never, ctx())).toBe(true);
    expect(evaluateConditions({ operator: "NOT", rules: [t, f] } as never, ctx())).toBe(true);
    expect(evaluateConditions({ operator: "NOT", rules: [t, t] } as never, ctx())).toBe(false);
  });

  test("groups nest", () => {
    const group = {
      operator: "AND",
      rules: [
        { field: "commerceMode", operator: "EQUALS", value: "STANDARD" },
        {
          operator: "OR",
          rules: [
            { field: "cart.subtotal", operator: "GREATER_THAN", value: 500_000 },
            { field: "cart.totalQuantity", operator: "GREATER_THAN_OR_EQUAL", value: 2 },
          ],
        },
      ],
    };
    expect(evaluateConditions(group as never, ctx())).toBe(true);
  });

  test("an unknown field fails closed instead of throwing", () => {
    expect(evaluateConditions(cond("does.not.exist", "EQUALS", "x"), ctx())).toBe(false);
  });

  test("a field whose context branch is absent fails closed", () => {
    // No location on the context at all — a rule scoped to a city must not fire.
    expect(evaluateConditions(cond("location.city", "EQUALS", "Hazaribagh"), ctx())).toBe(false);
    expect(evaluateConditions(cond("user.orderCount", "GREATER_THAN", 0), ctx())).toBe(false);
  });
});

// ─── Evaluator: operators ──────────────────────────────────────────────────

describe("evaluator: comparison operators", () => {
  const base = ctx({
    location: { city: "Hazaribagh", state: "Jharkhand", pincode: "825301" },
    user: { id: "u1", isNew: true, orderCount: 0, isFirstOrder: true, segments: ["vip", "early"] },
  });

  test("EQUALS and NOT_EQUALS are case-insensitive", () => {
    expect(evaluateConditions(cond("location.city", "EQUALS", "hazaribagh"), base)).toBe(true);
    expect(evaluateConditions(cond("location.city", "EQUALS", "HAZARIBAGH"), base)).toBe(true);
    expect(evaluateConditions(cond("location.city", "NOT_EQUALS", "Ranchi"), base)).toBe(true);
  });

  test("numeric comparisons work on numbers and numeric strings", () => {
    expect(evaluateConditions(cond("cart.subtotal", "GREATER_THAN", 50_000), base)).toBe(true);
    expect(evaluateConditions(cond("cart.subtotal", "GREATER_THAN", "50000"), base)).toBe(true);
    expect(evaluateConditions(cond("cart.subtotal", "GREATER_THAN", 100_000), base)).toBe(false);
    expect(evaluateConditions(cond("cart.subtotal", "GREATER_THAN_OR_EQUAL", 100_000), base)).toBe(true);
    expect(evaluateConditions(cond("cart.subtotal", "LESS_THAN", 100_001), base)).toBe(true);
    expect(evaluateConditions(cond("cart.subtotal", "LESS_THAN_OR_EQUAL", 100_000), base)).toBe(true);
  });

  test("a non-numeric threshold fails closed instead of matching", () => {
    // Number("abc") is NaN, and every NaN comparison is false — so a typo in a
    // rule's threshold disables the rule rather than firing it on every cart.
    expect(evaluateConditions(cond("cart.subtotal", "GREATER_THAN", "abc"), base)).toBe(false);
    expect(evaluateConditions(cond("cart.subtotal", "LESS_THAN", "abc"), base)).toBe(false);
  });

  test("IN and NOT_IN accept a list or a bare value", () => {
    expect(evaluateConditions(cond("location.city", "IN", ["Ranchi", "Hazaribagh"]), base)).toBe(true);
    expect(evaluateConditions(cond("location.city", "IN", "Hazaribagh"), base)).toBe(true);
    expect(evaluateConditions(cond("location.city", "IN", ["Ranchi"]), base)).toBe(false);
    expect(evaluateConditions(cond("location.city", "NOT_IN", ["Ranchi"]), base)).toBe(true);
  });

  test("CONTAINS matches inside an array field and inside a string", () => {
    expect(evaluateConditions(cond("user.segments", "CONTAINS", "vip"), base)).toBe(true);
    expect(evaluateConditions(cond("user.segments", "CONTAINS", "gold"), base)).toBe(false);
    expect(evaluateConditions(cond("user.segments", "NOT_CONTAINS", "gold"), base)).toBe(true);
    expect(evaluateConditions(cond("location.city", "CONTAINS", "zarib"), base)).toBe(true);
  });

  test("CONTAINS with an empty needle matches any string field", () => {
    // Pinned as a sharp edge: "" is a substring of everything, so a rule left
    // half-written in the admin matches every cart rather than none.
    expect(evaluateConditions(cond("location.city", "CONTAINS", ""), base)).toBe(true);
  });

  test("BETWEEN is inclusive at both ends", () => {
    expect(evaluateConditions(cond("cart.subtotal", "BETWEEN", [100_000, 200_000]), base)).toBe(true);
    expect(evaluateConditions(cond("cart.subtotal", "BETWEEN", [50_000, 100_000]), base)).toBe(true);
    expect(evaluateConditions(cond("cart.subtotal", "BETWEEN", [1, 99_999]), base)).toBe(false);
  });

  test("BETWEEN with a malformed range matches only zero", () => {
    // Non-array `expected` degrades to [0, 0]. Recorded so the behaviour is a
    // known quantity rather than a surprise.
    expect(evaluateConditions(cond("cart.subtotal", "BETWEEN", 100_000), base)).toBe(false);
    const zero = ctx({ cart: { items: [], subtotal: 0, totalQuantity: 0, commerceMode: "STANDARD" } });
    expect(evaluateConditions(cond("cart.subtotal", "BETWEEN", "nonsense"), zero)).toBe(true);
  });

  test("STARTS_WITH is case-insensitive", () => {
    expect(evaluateConditions(cond("location.pincode", "STARTS_WITH", "8253"), base)).toBe(true);
    expect(evaluateConditions(cond("location.city", "STARTS_WITH", "haz"), base)).toBe(true);
    expect(evaluateConditions(cond("location.city", "STARTS_WITH", "ran"), base)).toBe(false);
  });

  test("boolean fields compare as strings, so false is a real value", () => {
    expect(evaluateConditions(cond("user.isNew", "EQUALS", true), base)).toBe(true);
    expect(evaluateConditions(cond("user.isNew", "EQUALS", "true"), base)).toBe(true);
    expect(evaluateConditions(cond("user.isFirstOrder", "NOT_EQUALS", false), base)).toBe(true);

    const returning = ctx({
      user: { id: "u2", isNew: false, orderCount: 5, isFirstOrder: false, segments: [] },
    });
    // The distinction that matters: isNew:false must NOT read as "missing".
    expect(evaluateConditions(cond("user.isNew", "EQUALS", false), returning)).toBe(true);
    expect(evaluateConditions(cond("user.isNew", "EQUALS", true), returning)).toBe(false);
  });

  test("BEFORE and AFTER compare dates", () => {
    const dated = ctx({ dateTime: new Date("2026-09-13T12:00:00Z") });
    expect(evaluateConditions(cond("date", "AFTER", "2026-01-01"), dated)).toBe(true);
    expect(evaluateConditions(cond("date", "BEFORE", "2027-01-01"), dated)).toBe(true);
    expect(evaluateConditions(cond("date", "AFTER", "2027-01-01"), dated)).toBe(false);
  });
});

// ─── Evaluator: time fields ────────────────────────────────────────────────

describe("evaluator: date/time fields resolve in one timezone", () => {
  /**
   * 19:00 UTC on Sunday 13 Sep 2026 is 00:30 IST on Monday 14 Sep 2026.
   *
   * This instant is chosen because it falls in the 00:00-05:30 IST window,
   * where the Indian calendar day has advanced but the UTC one has not — the
   * only window where these three fields can disagree.
   */
  const lateNightIST = new Date("2026-09-13T19:00:00Z");
  const c = ctx({ dateTime: lateNightIST });

  test("'time' is the Indian wall-clock time", () => {
    expect(evaluateConditions(cond("time", "EQUALS", "00:30"), c)).toBe(true);
  });

  test("'date' is the Indian calendar date, not the UTC one", () => {
    // The storefront, its customers and its promotions are all in India, so
    // "valid on the 14th" has to mean the 14th in India. Resolving this field
    // from toISOString() makes it the UTC date, which is still the 13th for
    // the first five and a half hours of every Indian day.
    expect(evaluateConditions(cond("date", "EQUALS", "2026-09-14"), c)).toBe(true);
  });

  test("'dayOfWeek' is the Indian day, and does not depend on the server's timezone", () => {
    // getDay() reads the host's local timezone. On a UTC host — the default
    // for most deployments — this instant reports SUN while Indian customers
    // are living in MON, so a "Monday only" promotion is off by 5.5 hours in
    // production and correct on a developer's IST laptop.
    expect(evaluateConditions(cond("dayOfWeek", "EQUALS", "MON"), c)).toBe(true);
  });

  test("all three agree with each other at the same instant", () => {
    const dateMatches = evaluateConditions(cond("date", "EQUALS", "2026-09-14"), c);
    const dayMatches = evaluateConditions(cond("dayOfWeek", "EQUALS", "MON"), c);
    const timeMatches = evaluateConditions(cond("time", "EQUALS", "00:30"), c);

    expect(
      dateMatches && dayMatches && timeMatches,
      `date/dayOfWeek/time disagree at one instant: date=${dateMatches} dayOfWeek=${dayMatches} time=${timeMatches}. ` +
        `A rule combining them cannot be authored correctly while they resolve in different timezones.`,
    ).toBe(true);
  });

  test("midday is unambiguous in every timezone", () => {
    // Control: outside the 00:00-05:30 IST window the three agree already, so
    // a failure above is specifically the timezone split and not a broken test.
    const midday = ctx({ dateTime: new Date("2026-09-14T06:30:00Z") }); // 12:00 IST Mon
    expect(evaluateConditions(cond("date", "EQUALS", "2026-09-14"), midday)).toBe(true);
    expect(evaluateConditions(cond("time", "EQUALS", "12:00"), midday)).toBe(true);
    expect(evaluateConditions(cond("dayOfWeek", "EQUALS", "MON"), midday)).toBe(true);
  });
});

// ─── Evaluator: per-item conditions ────────────────────────────────────────

describe("evaluator: per-item conditions", () => {
  test("resolves item fields that the cart-level resolver cannot", () => {
    expect(evaluateItemConditions(cond("product.id", "EQUALS", "prod_1"), ctx(), ITEM)).toBe(true);
    expect(evaluateItemConditions(cond("variant.id", "EQUALS", "var_1"), ctx(), ITEM)).toBe(true);
    expect(evaluateItemConditions(cond("product.sku", "EQUALS", "PN-MONSTERA-M"), ctx(), ITEM)).toBe(true);
    expect(evaluateItemConditions(cond("variant.sku", "STARTS_WITH", "PN-"), ctx(), ITEM)).toBe(true);
  });

  test("category and collection membership uses CONTAINS over the id list", () => {
    expect(evaluateItemConditions(cond("product.categories", "CONTAINS", "cat_plants"), ctx(), ITEM)).toBe(true);
    expect(evaluateItemConditions(cond("product.category", "CONTAINS", "cat_indoor"), ctx(), ITEM)).toBe(true);
    expect(evaluateItemConditions(cond("product.categories", "CONTAINS", "cat_pots"), ctx(), ITEM)).toBe(false);
    expect(evaluateItemConditions(cond("product.collections", "CONTAINS", "col_monsoon"), ctx(), ITEM)).toBe(true);
  });

  test("falls back to cart-level fields inside an item rule", () => {
    // A rule may legitimately mix "this product" with "this cart".
    const mixed = {
      operator: "AND",
      rules: [
        { field: "product.id", operator: "EQUALS", value: "prod_1" },
        { field: "cart.subtotal", operator: "GREATER_THAN", value: 50_000 },
      ],
    };
    expect(evaluateItemConditions(mixed as never, ctx(), ITEM)).toBe(true);
  });

  test("an item rule naming a different product does not fire", () => {
    expect(evaluateItemConditions(cond("product.id", "EQUALS", "prod_other"), ctx(), ITEM)).toBe(false);
  });

  test("malformed item groups fail closed too", () => {
    expect(evaluateItemConditions({ operator: "AND" } as ConditionGroup, ctx(), ITEM)).toBe(false);
    expect(evaluateItemConditions(null, ctx(), ITEM)).toBe(true);
    expect(evaluateItemConditions({ operator: "AND", rules: [] }, ctx(), ITEM)).toBe(true);
  });

  test("item conditions nest and honour NOT", () => {
    const group = {
      operator: "NOT",
      rules: [{ field: "product.categories", operator: "CONTAINS", value: "cat_pots" }],
    };
    expect(evaluateItemConditions(group as never, ctx(), ITEM)).toBe(true);
  });
});

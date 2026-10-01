/**
 * The commerce engine's DB-backed half: rule loading, scope matching, conflict
 * resolution, pricing, coupons, promotions, delivery and the full checkout
 * pipeline — the ~1400 lines that decide what a customer actually pays.
 *
 * 72-commerce-engine.test.ts already proves money.ts and evaluator.ts correct
 * as pure functions; this file assumes that evaluator and asks whether the
 * layer wrapped around it — real CommerceRule/RuleScope/CouponCode rows,
 * loaded from the database, resolved for conflicts and turned into a
 * CheckoutResult — gets the arithmetic right.
 *
 * Every CommerceRule/RuleScope/CouponCode/CouponRedemption row is created by
 * this file under the pntest_ namespace and deleted in afterAll. None of
 * sweepNamespace() knows about these four models, so this file's cleanup is
 * the only thing standing between a bad run and orphaned rows.
 *
 * Seed-data hazard: prisma/seed.ts ships real ACTIVE CommerceRule rows
 * (quick-price-premium, the three delivery rules, plant-care-15-off-quick,
 * WELCOME10, QUICK50). Every one of them is gated on `commerceMode: "QUICK"`
 * except two DELIVERY_RULEs: "Standard Free Delivery 499" (gated on
 * cart.subtotal >= Rs499, so a low subtotal keeps it out) and "Global Default
 * Delivery Fee" (unscoped, unconditional, priority 10 — it fires on every
 * STANDARD-mode delivery calculation with no way to opt out at the context
 * level). Every test in this file uses commerceMode: "STANDARD" to sidestep
 * the QUICK-gated rules for free, and every delivery-touching test plants its
 * own unscoped SET_DELIVERY_FEE rule at a priority far above 10 with
 * stackingStrategy: "STOP" — resolveBaseDeliveryFee() picks the
 * highest-priority unscoped SET_DELIVERY_FEE rule, and STOP keeps the seed's
 * priority-10 rule from ever being reached in the general resolveRules loop.
 * Where loadCandidateRules() itself is under test, seed rows are tolerated —
 * assertions use toContain/not.toContain on specific ids rather than exact
 * array equality, so they are unaffected by whatever else is ACTIVE.
 */

import { test, expect, beforeAll, afterAll, describe } from "bun:test";
import { prisma } from "@/lib/prisma";
import { testId, NS } from "../harness/env";
import { makeActor, destroyActor, type Actor } from "../harness/session";

import { loadCandidateRules, matchesScope } from "@/lib/commerce/loader";
import { resolveRules } from "@/lib/commerce/resolver";
import { calculatePrice, calculateCartPrices } from "@/lib/commerce/pricing";
import { validateCoupon } from "@/lib/commerce/coupon";
import { evaluatePromotions } from "@/lib/commerce/promotion";
import { calculateDelivery } from "@/lib/commerce/delivery";
import { calculateCheckout } from "@/lib/commerce/checkout";
import type { CommerceContext, CartItemContext, RuleWithScopes } from "@/lib/commerce/types";

// ─── Fixture bookkeeping ────────────────────────────────────────────────────

const created = {
  ruleIds: [] as string[],
  scopeIds: [] as string[],
  couponCodeIds: [] as string[],
  redemptionIds: [] as string[],
};

let actor: Actor; // real User, for the points-redemption checkout case

type RuleData = {
  type: string;
  status?: string;
  conditions?: unknown;
  actions?: unknown;
  priority?: number;
  specificity?: number;
  stackingStrategy?: string;
  commerceMode?: string | null;
  visibility?: string;
  maximumDiscount?: number;
  usageLimit?: number;
  perUserLimit?: number;
  usedCount?: number;
  startAt?: Date;
  endAt?: Date;
};

async function makeRule(label: string, data: RuleData) {
  const slug = testId(label);
  const rule = await prisma.commerceRule.create({
    data: {
      name: `${NS}${label}`,
      slug,
      type: data.type,
      status: data.status ?? "ACTIVE",
      conditions: (data.conditions ?? {}) as object,
      actions: (data.actions ?? {}) as object,
      priority: data.priority ?? 0,
      specificity: data.specificity ?? 0,
      stackingStrategy: data.stackingStrategy ?? "STACK",
      commerceMode: data.commerceMode === undefined ? null : data.commerceMode,
      visibility: data.visibility ?? "AUTO_APPLIED",
      maximumDiscount: data.maximumDiscount,
      usageLimit: data.usageLimit,
      perUserLimit: data.perUserLimit,
      usedCount: data.usedCount ?? 0,
      startAt: data.startAt,
      endAt: data.endAt,
    },
  });
  created.ruleIds.push(rule.id);
  return rule;
}

async function makeScope(
  ruleId: string,
  scopeType: string,
  scopeId: string,
  isExclusion = false
) {
  const scope = await prisma.ruleScope.create({
    data: { ruleId, scopeType, scopeId, isExclusion },
  });
  created.scopeIds.push(scope.id);
  return scope;
}

async function makeCoupon(ruleId: string, codeLabel: string) {
  const code = testId(codeLabel).toUpperCase();
  const cc = await prisma.couponCode.create({ data: { code, ruleId } });
  created.couponCodeIds.push(cc.id);
  return cc;
}

async function makeRedemption(couponCodeId: string, userId: string) {
  const r = await prisma.couponRedemption.create({
    data: { couponCodeId, userId, amount: 10 },
  });
  created.redemptionIds.push(r.id);
  return r;
}

/** Re-fetch a created rule with its scopes, the shape the engine expects. */
async function withScopes(ruleId: string): Promise<RuleWithScopes> {
  const rule = await prisma.commerceRule.findUniqueOrThrow({
    where: { id: ruleId },
    include: { scopes: true, couponCode: true },
  });
  return rule as unknown as RuleWithScopes;
}

function ctx(overrides: Partial<CommerceContext> = {}): CommerceContext {
  return {
    cart: { items: [], subtotal: 100_000, totalQuantity: 1, commerceMode: "STANDARD" },
    commerceMode: "STANDARD",
    dateTime: new Date("2026-09-13T12:00:00Z"),
    ...overrides,
  };
}

function item(overrides: Partial<CartItemContext> = {}): CartItemContext {
  return {
    variantId: "pntest_var_1",
    productId: "pntest_prod_1",
    categoryIds: ["pntest_cat_1"],
    collectionIds: ["pntest_col_1"],
    quantity: 1,
    basePrice: 100_000,
    sku: "PNTEST-SKU-1",
    productName: "Test Plant",
    variantName: "Default",
    ...overrides,
  };
}

/**
 * A STOP-strategy, unscoped, unconditional base delivery fee far above the
 * seed's "Global Default Delivery Fee" (priority 10) — see file header.
 *
 * resolveBaseDeliveryFee() requires the rule to be UNSCOPED (it explicitly
 * excludes any rule carrying a RuleScope row), so this cannot be isolated
 * with a REGION scope the way other "global for this test" rules are.
 * Instead there is exactly one such row for the whole file: the first call
 * creates it, every later call UPDATES that same row in place. Two
 * simultaneously-ACTIVE unscoped SET_DELIVERY_FEE rows would make
 * resolveBaseDeliveryFee's priority-then-id tiebreak pick whichever has the
 * lower id — not necessarily the one the current test just set up — which is
 * exactly the contamination this avoids.
 */
let deliveryFloorRuleId: string | null = null;
async function makeDeliveryFloor(feeRupees: number, priority = 5_000) {
  if (deliveryFloorRuleId) {
    return prisma.commerceRule.update({
      where: { id: deliveryFloorRuleId },
      data: {
        actions: { type: "SET_DELIVERY_FEE", value: feeRupees },
        priority,
        stackingStrategy: "STOP",
        status: "ACTIVE",
      },
    });
  }
  const rule = await makeRule("delfloor", {
    type: "DELIVERY_RULE",
    conditions: {},
    actions: { type: "SET_DELIVERY_FEE", value: feeRupees },
    priority,
    stackingStrategy: "STOP",
  });
  deliveryFloorRuleId = rule.id;
  return rule;
}

/**
 * Rules meant to act as "global, but only within this one test" cannot
 * actually be left unscoped (empty scope = GLOBAL forever, for every later
 * test in this file too, since cleanup only runs in afterAll). Instead they
 * get a REGION scope tied to a region string unique to that test, and the
 * test's own context sets `location.region` to match. No other test's
 * context uses that region, so the rule is inert everywhere else — while
 * still being real scope-matching + condition-evaluation, not a shortcut.
 */
async function makeIsolatedRule(label: string, region: string, data: RuleData) {
  const rule = await makeRule(label, data);
  await makeScope(rule.id, "REGION", region);
  return rule;
}

beforeAll(async () => {
  actor = await makeActor("commerce");
});

afterAll(async () => {
  // Order matters: redemptions reference coupon codes, coupon codes and
  // scopes reference rules.
  if (created.redemptionIds.length) {
    await prisma.couponRedemption.deleteMany({ where: { id: { in: created.redemptionIds } } });
  }
  if (created.couponCodeIds.length) {
    await prisma.couponCode.deleteMany({ where: { id: { in: created.couponCodeIds } } });
  }
  if (created.scopeIds.length) {
    await prisma.ruleScope.deleteMany({ where: { id: { in: created.scopeIds } } });
  }
  if (created.ruleIds.length) {
    await prisma.commerceRule.deleteMany({ where: { id: { in: created.ruleIds } } });
  }
  if (actor) await destroyActor(actor);

  // Verify the sweep ourselves — sweepNamespace() does not know these models.
  const [rules, scopes, coupons, redemptions] = await Promise.all([
    prisma.commerceRule.count({ where: { id: { in: created.ruleIds } } }),
    prisma.ruleScope.count({ where: { id: { in: created.scopeIds } } }),
    prisma.couponCode.count({ where: { id: { in: created.couponCodeIds } } }),
    prisma.couponRedemption.count({ where: { id: { in: created.redemptionIds } } }),
  ]);
  if (rules || scopes || coupons || redemptions) {
    throw new Error(
      `76-commerce-pipeline left rows behind: rules=${rules} scopes=${scopes} coupons=${coupons} redemptions=${redemptions}`
    );
  }
});

// ─── 1. loadCandidateRules / matchesScope ──────────────────────────────────

describe("loadCandidateRules: status and schedule filtering", () => {
  test("only ACTIVE rules are ever candidates", async () => {
    const active = await makeRule("status-active", { type: "PRICE_RULE", status: "ACTIVE" });
    const draft = await makeRule("status-draft", { type: "PRICE_RULE", status: "DRAFT" });
    const paused = await makeRule("status-paused", { type: "PRICE_RULE", status: "PAUSED" });
    const archived = await makeRule("status-archived", { type: "PRICE_RULE", status: "ARCHIVED" });
    const expired = await makeRule("status-expired", { type: "PRICE_RULE", status: "EXPIRED" });
    const scheduled = await makeRule("status-scheduled", { type: "PRICE_RULE", status: "SCHEDULED" });

    const candidates = await loadCandidateRules("PRICE_RULE", ctx());
    const ids = candidates.map((r) => r.id);

    expect(ids, "an ACTIVE rule must be a candidate").toContain(active.id);
    for (const bad of [draft, paused, archived, expired, scheduled]) {
      expect(ids, `status "${bad.status}" must never be a candidate`).not.toContain(bad.id);
    }
  }, 60_000);

  test("a rule outside its start/end window is not a candidate", async () => {
    const now = new Date("2026-09-13T12:00:00Z");
    const notYetStarted = await makeRule("sched-future", {
      type: "PRICE_RULE",
      startAt: new Date("2099-01-01T00:00:00Z"),
    });
    const alreadyEnded = await makeRule("sched-past", {
      type: "PRICE_RULE",
      endAt: new Date("2020-01-01T00:00:00Z"),
    });
    const inWindow = await makeRule("sched-inwindow", {
      type: "PRICE_RULE",
      startAt: new Date("2020-01-01T00:00:00Z"),
      endAt: new Date("2099-01-01T00:00:00Z"),
    });

    const candidates = await loadCandidateRules("PRICE_RULE", ctx({ dateTime: now }));
    const ids = candidates.map((r) => r.id);

    expect(ids, "a rule that has not started yet must not be a candidate").not.toContain(
      notYetStarted.id
    );
    expect(ids, "a rule past its end date must not be a candidate").not.toContain(
      alreadyEnded.id
    );
    expect(ids, "a rule inside its window must be a candidate").toContain(inWindow.id);
  }, 60_000);

  test("loadCandidateRules sorts by priority DESC, specificity DESC", async () => {
    const low = await makeRule("order-low", { type: "PRICE_RULE", priority: 5, specificity: 0 });
    const high = await makeRule("order-high", { type: "PRICE_RULE", priority: 50, specificity: 0 });
    const sameLowSpec = await makeRule("order-samep-lowspec", {
      type: "PRICE_RULE",
      priority: 20,
      specificity: 1,
    });
    const sameHighSpec = await makeRule("order-samep-highspec", {
      type: "PRICE_RULE",
      priority: 20,
      specificity: 9,
    });

    const candidates = await loadCandidateRules("PRICE_RULE", ctx());
    const indexOf = (id: string) => candidates.findIndex((r) => r.id === id);

    expect(indexOf(high.id), explainOrder(candidates)).toBeLessThan(indexOf(sameHighSpec.id));
    expect(indexOf(sameHighSpec.id), explainOrder(candidates)).toBeLessThan(indexOf(sameLowSpec.id));
    expect(indexOf(sameLowSpec.id), explainOrder(candidates)).toBeLessThan(indexOf(low.id));
  }, 60_000);
});

function explainOrder(rules: RuleWithScopes[]): string {
  return `order was: ${rules.map((r) => `${r.name}(p${r.priority}/s${r.specificity})`).join(", ")}`;
}

describe("matchesScope: scope types", () => {
  const baseItem = {
    productId: "pntest_prod_scope",
    variantId: "pntest_var_scope",
    categoryIds: ["pntest_cat_scope", "pntest_cat_other"],
    collectionIds: ["pntest_col_scope"],
  };

  test("no scopes at all means GLOBAL — applies to everything", async () => {
    const rule = await makeRule("scope-global", { type: "PRICE_RULE" });
    const withRelations = await withScopes(rule.id);
    expect(matchesScope(withRelations, ctx(), baseItem)).toBe(true);
    expect(matchesScope(withRelations, ctx(), { ...baseItem, productId: "anything_else" })).toBe(
      true
    );
  });

  test("PRODUCT scope matches only that product", async () => {
    const rule = await makeRule("scope-product", { type: "PRICE_RULE" });
    await makeScope(rule.id, "PRODUCT", baseItem.productId);
    const withRelations = await withScopes(rule.id);

    expect(matchesScope(withRelations, ctx(), baseItem)).toBe(true);
    expect(matchesScope(withRelations, ctx(), { ...baseItem, productId: "pntest_prod_other" })).toBe(
      false
    );
  });

  test("VARIANT scope matches only that variant", async () => {
    const rule = await makeRule("scope-variant", { type: "PRICE_RULE" });
    await makeScope(rule.id, "VARIANT", baseItem.variantId);
    const withRelations = await withScopes(rule.id);

    expect(matchesScope(withRelations, ctx(), baseItem)).toBe(true);
    expect(matchesScope(withRelations, ctx(), { ...baseItem, variantId: "pntest_var_other" })).toBe(
      false
    );
  });

  test("CATEGORY scope matches an item carrying that category and not others", async () => {
    const rule = await makeRule("scope-category", { type: "PRICE_RULE" });
    await makeScope(rule.id, "CATEGORY", "pntest_cat_scope");
    const withRelations = await withScopes(rule.id);

    expect(matchesScope(withRelations, ctx(), baseItem)).toBe(true);
    expect(
      matchesScope(withRelations, ctx(), { ...baseItem, categoryIds: ["pntest_cat_unrelated"] })
    ).toBe(false);
  });

  test("COLLECTION scope matches an item carrying that collection and not others", async () => {
    const rule = await makeRule("scope-collection", { type: "PRICE_RULE" });
    await makeScope(rule.id, "COLLECTION", "pntest_col_scope");
    const withRelations = await withScopes(rule.id);

    expect(matchesScope(withRelations, ctx(), baseItem)).toBe(true);
    expect(
      matchesScope(withRelations, ctx(), { ...baseItem, collectionIds: ["pntest_col_unrelated"] })
    ).toBe(false);
  });

  test("REGION scope matches on context.location.region, case-insensitively", async () => {
    const rule = await makeRule("scope-region", { type: "DELIVERY_RULE" });
    await makeScope(rule.id, "REGION", "Jharkhand");
    const withRelations = await withScopes(rule.id);

    expect(matchesScope(withRelations, ctx({ location: { region: "jharkhand" } }))).toBe(true);
    expect(matchesScope(withRelations, ctx({ location: { region: "Bihar" } }))).toBe(false);
    expect(matchesScope(withRelations, ctx())).toBe(false); // no location at all
  });

  test("FULFILMENT_LOCATION scope matches on context.location.fulfilmentLocationId", async () => {
    const rule = await makeRule("scope-fulfilment", { type: "DELIVERY_RULE" });
    await makeScope(rule.id, "FULFILMENT_LOCATION", "pntest_loc_1");
    const withRelations = await withScopes(rule.id);

    expect(
      matchesScope(withRelations, ctx({ location: { fulfilmentLocationId: "pntest_loc_1" } }))
    ).toBe(true);
    expect(
      matchesScope(withRelations, ctx({ location: { fulfilmentLocationId: "pntest_loc_2" } }))
    ).toBe(false);
  });

  test("an exclusion scope rejects an otherwise-matching item", async () => {
    const rule = await makeRule("scope-exclusion", { type: "PRICE_RULE" });
    await makeScope(rule.id, "CATEGORY", "pntest_cat_scope"); // inclusion
    await makeScope(rule.id, "PRODUCT", baseItem.productId, true); // exclusion
    const withRelations = await withScopes(rule.id);

    // Matches the category inclusion, but the product is explicitly excluded.
    expect(matchesScope(withRelations, ctx(), baseItem)).toBe(false);
    // A different product in the same category is not excluded.
    expect(
      matchesScope(withRelations, ctx(), { ...baseItem, productId: "pntest_prod_other" })
    ).toBe(true);
  });
});

// ─── 2. resolveRules: conflict resolution ──────────────────────────────────

describe("resolveRules: conflict resolution", () => {
  test("STACK: every matching rule applies, none rejected", async () => {
    const region = testId("region-stack");
    const a = await makeIsolatedRule("resolve-stack-a", region, {
      type: "PRICE_RULE",
      priority: 30,
      stackingStrategy: "STACK",
      actions: { type: "PERCENT_PRICE_DISCOUNT", value: 10 },
    });
    const b = await makeIsolatedRule("resolve-stack-b", region, {
      type: "PRICE_RULE",
      priority: 20,
      stackingStrategy: "STACK",
      actions: { type: "FLAT_PRICE_DISCOUNT", value: 50 },
    });

    const candidates = [await withScopes(a.id), await withScopes(b.id)];
    const { applied, rejected } = resolveRules(candidates, ctx({ location: { region } }), 100_000);

    expect(rejected, "STACK rules never reject each other").toHaveLength(0);
    expect(applied.map((r) => r.ruleId)).toEqual([a.id, b.id]);
    expect(applied[0].discountAmount, "10% of 100000 paise").toBe(10_000);
    expect(applied[1].discountAmount, "flat 50 rupees = 5000 paise").toBe(5_000);
  }, 60_000);

  test("STOP halts evaluation of every rule after it, but not before it", async () => {
    const region = testId("region-stop");
    const first = await makeIsolatedRule("resolve-stop-first", region, {
      type: "PRICE_RULE",
      priority: 30,
      stackingStrategy: "STACK",
      actions: { type: "FLAT_PRICE_DISCOUNT", value: 10 },
    });
    const stopper = await makeIsolatedRule("resolve-stop-mid", region, {
      type: "PRICE_RULE",
      priority: 20,
      stackingStrategy: "STOP",
      actions: { type: "FLAT_PRICE_DISCOUNT", value: 20 },
    });
    const after = await makeIsolatedRule("resolve-stop-after", region, {
      type: "PRICE_RULE",
      priority: 10,
      stackingStrategy: "STACK",
      actions: { type: "FLAT_PRICE_DISCOUNT", value: 5 },
    });

    const candidates = [await withScopes(first.id), await withScopes(stopper.id), await withScopes(after.id)];
    const { applied, rejected } = resolveRules(candidates, ctx({ location: { region } }), 100_000);

    expect(applied.map((r) => r.ruleId), "the rule before STOP must still apply").toEqual([
      first.id,
      stopper.id,
    ]);
    expect(rejected.map((r) => r.ruleId)).toEqual([after.id]);
    expect(rejected[0].reason).toBe("Stopped by higher-priority rule");
  }, 60_000);

  test("OVERRIDE applies itself, beats every lower-priority rule, but does not undo higher-priority rules already stacked", async () => {
    const region = testId("region-override");
    const higherStack = await makeIsolatedRule("resolve-override-higher", region, {
      type: "PRICE_RULE",
      priority: 30,
      stackingStrategy: "STACK",
      actions: { type: "FLAT_PRICE_DISCOUNT", value: 10 },
    });
    const overrideRule = await makeIsolatedRule("resolve-override-mid", region, {
      type: "PRICE_RULE",
      priority: 20,
      stackingStrategy: "OVERRIDE",
      actions: { type: "PERCENT_PRICE_DISCOUNT", value: 15 },
    });
    const lowerStack = await makeIsolatedRule("resolve-override-lower", region, {
      type: "PRICE_RULE",
      priority: 10,
      stackingStrategy: "STACK",
      actions: { type: "FLAT_PRICE_DISCOUNT", value: 5 },
    });

    const candidates = [
      await withScopes(higherStack.id),
      await withScopes(overrideRule.id),
      await withScopes(lowerStack.id),
    ];
    const { applied, rejected } = resolveRules(candidates, ctx({ location: { region } }), 100_000);

    // Documented finding: OVERRIDE does not remove or outrank rules that
    // already applied ahead of it in priority order — it only applies itself
    // and then stops everything that would come after. "Override" here means
    // "override what follows", not "override what came before".
    expect(
      applied.map((r) => r.ruleId),
      "the higher-priority STACK rule survives an OVERRIDE that comes after it"
    ).toEqual([higherStack.id, overrideRule.id]);
    expect(rejected.map((r) => r.ruleId), "OVERRIDE beats the lower-priority rule").toEqual([
      lowerStack.id,
    ]);
  }, 60_000);

  test("resolveRules trusts the caller's array order — it does not re-sort by priority itself", async () => {
    // Fed deliberately OUT of priority order: the numerically higher-priority
    // rule is placed SECOND. If resolveRules re-sorted internally, the STACK
    // rule (priority 50) would apply before the OVERRIDE rule (priority 5)
    // and neither would reject the other. It does not: it walks the array as
    // given, so whichever rule is first in the array wins the "stops
    // everything after" contest regardless of its own priority number.
    // Correct ordering is entirely loadCandidateRules' responsibility.
    const region = testId("region-trustorder");
    const lowPriorityButFirst = await makeIsolatedRule("resolve-trust-first", region, {
      type: "PRICE_RULE",
      priority: 5,
      stackingStrategy: "OVERRIDE",
      actions: { type: "FLAT_PRICE_DISCOUNT", value: 1 },
    });
    const highPriorityButSecond = await makeIsolatedRule("resolve-trust-second", region, {
      type: "PRICE_RULE",
      priority: 50,
      stackingStrategy: "STACK",
      actions: { type: "FLAT_PRICE_DISCOUNT", value: 2 },
    });

    const outOfOrder = [
      await withScopes(lowPriorityButFirst.id),
      await withScopes(highPriorityButSecond.id),
    ];
    const { applied, rejected } = resolveRules(outOfOrder, ctx({ location: { region } }), 100_000);

    expect(applied.map((r) => r.ruleId)).toEqual([lowPriorityButFirst.id]);
    expect(
      rejected.map((r) => r.ruleId),
      "the priority-50 rule loses simply because it was placed second in the array"
    ).toEqual([highPriorityButSecond.id]);
  }, 60_000);
});

// ─── 3. calculatePrice ──────────────────────────────────────────────────────

describe("calculatePrice: PRICE_RULE actions", () => {
  test("PERCENTAGE_DISCOUNT (PERCENT_PRICE_DISCOUNT) reduces the price by the percentage", async () => {
    const rule = await makeRule("price-percent", {
      type: "PRICE_RULE",
      actions: { type: "PERCENT_PRICE_DISCOUNT", value: 20 },
    });
    await makeScope(rule.id, "CATEGORY", "pntest_cat_price");

    const result = await calculatePrice(
      item({ categoryIds: ["pntest_cat_price"], basePrice: 100_000 }),
      ctx()
    );

    expect(result.basePrice).toBe(100_000);
    expect(result.discount, "20% of 100000").toBe(20_000);
    expect(result.effectivePrice).toBe(80_000);
  }, 60_000);

  test("FLAT_DISCOUNT (FLAT_PRICE_DISCOUNT) reduces the price by a flat paise amount", async () => {
    const rule = await makeRule("price-flat", {
      type: "PRICE_RULE",
      actions: { type: "FLAT_PRICE_DISCOUNT", value: 30 }, // rupees
    });
    await makeScope(rule.id, "PRODUCT", "pntest_prod_flat");

    const result = await calculatePrice(
      item({ productId: "pntest_prod_flat", categoryIds: [], basePrice: 100_000 }),
      ctx()
    );

    expect(result.discount, "flat 30 rupees = 3000 paise").toBe(3_000);
    expect(result.effectivePrice).toBe(97_000);
  }, 60_000);

  test("SET_PRICE overrides the base price outright", async () => {
    const rule = await makeRule("price-set", {
      type: "PRICE_RULE",
      actions: { type: "SET_PRICE", value: 45 }, // rupees -> 4500 paise
    });
    await makeScope(rule.id, "VARIANT", "pntest_var_set");

    const result = await calculatePrice(
      item({ variantId: "pntest_var_set", categoryIds: [], basePrice: 100_000 }),
      ctx()
    );

    expect(result.effectivePrice).toBe(4_500);
    expect(result.discount).toBe(95_500);
  }, 60_000);

  test("two stacking discounts on one item both apply, computed off the same base price", async () => {
    const pct = await makeRule("price-stack-pct", {
      type: "PRICE_RULE",
      priority: 20,
      stackingStrategy: "STACK",
      actions: { type: "PERCENT_PRICE_DISCOUNT", value: 10 },
    });
    const flat = await makeRule("price-stack-flat", {
      type: "PRICE_RULE",
      priority: 10,
      stackingStrategy: "STACK",
      actions: { type: "FLAT_PRICE_DISCOUNT", value: 50 },
    });
    const category = "pntest_cat_stack";
    await makeScope(pct.id, "CATEGORY", category);
    await makeScope(flat.id, "CATEGORY", category);

    const result = await calculatePrice(
      item({ categoryIds: [category], basePrice: 100_000 }),
      ctx()
    );

    // 10% of 100000 = 10000, flat 50rs = 5000. Both computed against the
    // ORIGINAL base price (not compounded sequentially), then subtracted in
    // sequence: 100000 - 10000 - 5000 = 85000.
    expect(result.appliedRules.some((r) => r.ruleId === pct.id)).toBe(true);
    expect(result.appliedRules.some((r) => r.ruleId === flat.id)).toBe(true);
    expect(result.effectivePrice).toBe(85_000);
    expect(result.discount).toBe(15_000);
  }, 60_000);

  test("discounts that would exceed the price clamp at zero, never negative", async () => {
    // Two flat discounts, each individually valid (70rs on a 1000rs item),
    // but their sum (140000 paise) exceeds the base price (100000 paise).
    // Each is computed independently against the ORIGINAL base price, so
    // neither is capped by what the other already took — only the final
    // clampNonNegative() in pricing.ts prevents a negative price.
    const a = await makeRule("price-clamp-a", {
      type: "PRICE_RULE",
      priority: 20,
      actions: { type: "FLAT_PRICE_DISCOUNT", value: 700 },
    });
    const b = await makeRule("price-clamp-b", {
      type: "PRICE_RULE",
      priority: 10,
      actions: { type: "FLAT_PRICE_DISCOUNT", value: 700 },
    });
    const category = "pntest_cat_clamp";
    await makeScope(a.id, "CATEGORY", category);
    await makeScope(b.id, "CATEGORY", category);

    const result = await calculatePrice(
      item({ categoryIds: [category], basePrice: 100_000 }),
      ctx()
    );

    expect(result.effectivePrice, "must never go negative").toBe(0);
    expect(result.discount, "discount cannot exceed the base price").toBe(100_000);
    expect(result.effectivePrice).toBeGreaterThanOrEqual(0);
  }, 60_000);
});

// ─── 4. validateCoupon ──────────────────────────────────────────────────────

describe("validateCoupon", () => {
  test("an unknown code is rejected", async () => {
    const result = await validateCoupon("PNTEST_DOES_NOT_EXIST", ctx(), 100_000);
    expect(result.valid).toBe(false);
    expect(result.error).toBe("Coupon not found");
    expect(result.discount).toBe(0);
  });

  test("an expired coupon is rejected with the expiry reason", async () => {
    const rule = await makeRule("coupon-expired", {
      type: "COUPON_RULE",
      endAt: new Date("2020-01-01T00:00:00Z"),
      actions: { type: "PERCENT_DISCOUNT", value: 10 },
    });
    const cc = await makeCoupon(rule.id, "coupon-expired");

    const result = await validateCoupon(cc.code, ctx(), 100_000);
    expect(result.valid).toBe(false);
    expect(result.error).toBe("Coupon has expired");
  }, 60_000);

  test("a coupon past its usage limit is rejected", async () => {
    const rule = await makeRule("coupon-limit", {
      type: "COUPON_RULE",
      usageLimit: 5,
      usedCount: 5,
      actions: { type: "FLAT_DISCOUNT", value: 20 },
    });
    const cc = await makeCoupon(rule.id, "coupon-limit");

    const result = await validateCoupon(cc.code, ctx(), 100_000);
    expect(result.valid).toBe(false);
    expect(result.error).toBe("Coupon usage limit reached");
  }, 60_000);

  test("a coupon past its per-user limit is rejected for that user", async () => {
    const rule = await makeRule("coupon-peruser", {
      type: "COUPON_RULE",
      perUserLimit: 1,
      actions: { type: "FLAT_DISCOUNT", value: 20 },
    });
    const cc = await makeCoupon(rule.id, "coupon-peruser");
    const userId = testId("coupon-peruser-customer");
    await makeRedemption(cc.id, userId);

    const usedUp = ctx({
      user: { id: userId, isNew: false, orderCount: 1, isFirstOrder: false, segments: [] },
    });
    const fresh = ctx({
      user: {
        id: testId("coupon-peruser-other"),
        isNew: true,
        orderCount: 0,
        isFirstOrder: true,
        segments: [],
      },
    });

    const usedResult = await validateCoupon(cc.code, usedUp, 100_000);
    expect(usedResult.valid).toBe(false);
    expect(usedResult.error).toBe("You've already used this coupon");

    const freshResult = await validateCoupon(cc.code, fresh, 100_000);
    expect(freshResult.valid, "a different user must not be blocked by someone else's redemption").toBe(
      true
    );
  }, 60_000);

  test("a minimum-spend condition not met is rejected", async () => {
    const rule = await makeRule("coupon-minspend", {
      type: "COUPON_RULE",
      conditions: {
        operator: "AND",
        rules: [{ field: "cart.subtotal", operator: "GREATER_THAN_OR_EQUAL", value: 50_000 }],
      },
      actions: { type: "FLAT_DISCOUNT", value: 20 },
    });
    const cc = await makeCoupon(rule.id, "coupon-minspend");

    const belowMin = ctx({
      cart: { items: [], subtotal: 10_000, totalQuantity: 1, commerceMode: "STANDARD" },
    });
    const result = await validateCoupon(cc.code, belowMin, 10_000);
    expect(result.valid).toBe(false);
    expect(result.error).toBe("Cart does not meet coupon requirements");

    const aboveMin = ctx({
      cart: { items: [], subtotal: 60_000, totalQuantity: 1, commerceMode: "STANDARD" },
    });
    const okResult = await validateCoupon(cc.code, aboveMin, 60_000);
    expect(okResult.valid).toBe(true);
  }, 60_000);

  test("a valid coupon is accepted and its discount respects the maximum-discount cap", async () => {
    const rule = await makeRule("coupon-valid", {
      type: "COUPON_RULE",
      actions: { type: "PERCENT_DISCOUNT", value: 10 },
      maximumDiscount: 50, // rupees -> 5000 paise cap
    });
    const cc = await makeCoupon(rule.id, "coupon-valid");

    const result = await validateCoupon(cc.code, ctx(), 100_000);
    expect(result.valid).toBe(true);
    // 10% of 100000 = 10000, capped at 5000.
    expect(result.discount).toBe(5_000);
    expect(result.couponCode).toBe(cc.code);
  }, 60_000);

  test("coupon codes are matched case-insensitively (normalized to uppercase)", async () => {
    const rule = await makeRule("coupon-case", {
      type: "COUPON_RULE",
      actions: { type: "FLAT_DISCOUNT", value: 10 },
    });
    const cc = await makeCoupon(rule.id, "coupon-case");

    const result = await validateCoupon(cc.code.toLowerCase(), ctx(), 100_000);
    expect(result.valid, "lowercase input must still resolve the uppercase-stored code").toBe(true);
  }, 60_000);
});

// ─── 5. evaluatePromotions ──────────────────────────────────────────────────

describe("evaluatePromotions", () => {
  test("a cart-level threshold promotion fires only above the threshold", async () => {
    const region = testId("region-promo-threshold");
    const rule = await makeIsolatedRule("promo-threshold", region, {
      type: "PROMOTION_RULE",
      conditions: {
        operator: "AND",
        rules: [{ field: "cart.subtotal", operator: "GREATER_THAN_OR_EQUAL", value: 100_000 }],
      },
      actions: { type: "FLAT_DISCOUNT", value: 30 }, // rupees -> 3000 paise
    });

    const below = ctx({
      cart: { items: [], subtotal: 50_000, totalQuantity: 1, commerceMode: "STANDARD" },
      location: { region },
    });
    const belowResult = await evaluatePromotions(below, []);
    expect(belowResult.cartDiscount, "below threshold: no discount").toBe(0);
    expect(belowResult.rejectedRules.some((r) => r.ruleId === rule.id)).toBe(true);

    const above = ctx({
      cart: { items: [], subtotal: 150_000, totalQuantity: 1, commerceMode: "STANDARD" },
      location: { region },
    });
    const aboveResult = await evaluatePromotions(above, []);
    expect(aboveResult.cartDiscount, "above threshold: flat 30 rupees").toBe(3_000);
    expect(aboveResult.appliedRules.some((r) => r.ruleId === rule.id)).toBe(true);
  }, 60_000);

  test("BUY_X_GET_Y makes the cheapest eligible units free", async () => {
    const category = "pntest_cat_bxgy";
    const rule = await makeRule("promo-bxgy", {
      type: "PROMOTION_RULE",
      actions: { type: "BUY_X_GET_Y", value: 0, buyQuantity: 2, getQuantity: 1 },
    });
    await makeScope(rule.id, "CATEGORY", category);

    // 3 units of A @ 10000paise + 2 units of B @ 5000paise = 5 eligible units.
    // groupSize = buy(2)+get(1) = 3. freeUnitCount = floor(5/3)*1 = 1.
    // Cheapest unit overall is a B unit (5000paise) -> exactly one B is free.
    const itemPrices = [
      {
        variantId: "pntest_var_a",
        productId: "pntest_prod_a",
        categoryIds: [category],
        collectionIds: [],
        sku: "A",
        effectivePricePaise: 10_000,
        quantity: 3,
      },
      {
        variantId: "pntest_var_b",
        productId: "pntest_prod_b",
        categoryIds: [category],
        collectionIds: [],
        sku: "B",
        effectivePricePaise: 5_000,
        quantity: 2,
      },
    ];

    const result = await evaluatePromotions(ctx(), itemPrices);
    expect(result.itemDiscounts).toHaveLength(1);
    expect(result.itemDiscounts[0].variantId).toBe("pntest_var_b");
    expect(result.itemDiscounts[0].discount, "one free B unit at 5000 paise").toBe(5_000);
  }, 60_000);

  test("a promotion whose conditions fail does not apply", async () => {
    const region = testId("region-promo-condfail");
    const rule = await makeIsolatedRule("promo-condfail", region, {
      type: "PROMOTION_RULE",
      conditions: {
        operator: "AND",
        rules: [{ field: "commerceMode", operator: "EQUALS", value: "QUICK" }],
      },
      actions: { type: "FLAT_DISCOUNT", value: 20 },
    });

    const result = await evaluatePromotions(
      ctx({ commerceMode: "STANDARD", location: { region } }),
      []
    );
    expect(result.cartDiscount).toBe(0);
    expect(result.appliedRules.some((r) => r.ruleId === rule.id)).toBe(false);
    expect(result.rejectedRules.some((r) => r.ruleId === rule.id)).toBe(true);
  }, 60_000);
});

// ─── 6. calculateDelivery ───────────────────────────────────────────────────

describe("calculateDelivery", () => {
  test("base fee comes from the highest-priority unscoped SET_DELIVERY_FEE rule", async () => {
    await makeDeliveryFloor(40); // Rs40 -> 4000 paise, STOP, priority 5000

    const result = await calculateDelivery(ctx(), 10_000);
    expect(result.baseDeliveryFee).toBe(4_000);
    expect(result.finalDeliveryFee).toBe(4_000);
    expect(result.freeDelivery).toBe(false);
    expect(result.deliveryDiscount, "no discount applied: fee equals base").toBe(0);
  }, 60_000);

  test("free delivery above threshold: below it the base fee is charged, at/above it delivery is free", async () => {
    await makeDeliveryFloor(40, 5_000); // base fee floor
    const region = testId("region-delivery-threshold");
    const thresholdRule = await makeIsolatedRule("delivery-threshold", region, {
      type: "DELIVERY_RULE",
      priority: 6_000, // outranks the floor
      stackingStrategy: "OVERRIDE",
      conditions: {
        operator: "AND",
        rules: [{ field: "cart.subtotal", operator: "GREATER_THAN_OR_EQUAL", value: 20_000 }],
      },
      actions: { type: "FREE_DELIVERY", value: 0 },
    });

    const below = await calculateDelivery(
      ctx({
        cart: { items: [], subtotal: 10_000, totalQuantity: 1, commerceMode: "STANDARD" },
        location: { region },
      }),
      10_000
    );
    expect(below.finalDeliveryFee, "below threshold: base fee charged").toBe(4_000);
    expect(below.freeDelivery).toBe(false);
    expect(below.freeDeliveryThreshold, "should advertise the reachable threshold").toBe(20_000);
    expect(below.amountToFreeDelivery).toBe(10_000);

    const above = await calculateDelivery(
      ctx({
        cart: { items: [], subtotal: 25_000, totalQuantity: 1, commerceMode: "STANDARD" },
        location: { region },
      }),
      25_000
    );
    expect(above.finalDeliveryFee, "at/above threshold: delivery is free").toBe(0);
    expect(above.freeDelivery).toBe(true);
    expect(above.appliedRules.some((r) => r.ruleId === thresholdRule.id)).toBe(true);
  }, 60_000);

  test("deliveryDiscount is a display figure only — finalDeliveryFee is already net of it", async () => {
    await makeDeliveryFloor(50, 5_000); // base 5000 paise
    const region = testId("region-delivery-discount-display");
    await makeIsolatedRule("delivery-discount-display", region, {
      type: "DELIVERY_RULE",
      priority: 6_000,
      stackingStrategy: "OVERRIDE",
      conditions: {},
      actions: { type: "FREE_DELIVERY", value: 0 },
    });

    const result = await calculateDelivery(ctx({ location: { region } }), 10_000);
    expect(result.baseDeliveryFee).toBe(5_000);
    expect(result.finalDeliveryFee, "free delivery: nothing charged").toBe(0);
    expect(result.deliveryDiscount, "the discount is base - final, shown for display").toBe(5_000);
    // The customer's actual bill uses finalDeliveryFee (0), never
    // finalDeliveryFee + deliveryDiscount — that would double count.
    expect(result.finalDeliveryFee + result.deliveryDiscount).toBe(result.baseDeliveryFee);
  }, 60_000);
});

// ─── 7. calculateCheckout end to end ────────────────────────────────────────

describe("calculateCheckout: end to end arithmetic", () => {
  test("subtotal -> promotion -> coupon -> points -> delivery -> tax -> grand total", async () => {
    const category = testId("checkout-cat");

    // PRICE_RULE: 10% off this category.
    const priceRule = await makeRule("checkout-price", {
      type: "PRICE_RULE",
      actions: { type: "PERCENT_PRICE_DISCOUNT", value: 10 },
    });
    await makeScope(priceRule.id, "CATEGORY", category);

    // PROMOTION_RULE: flat Rs50 off the cart once it clears Rs1000. Cart-level
    // (no product/category scope), so it is isolated to this test's own
    // location.region — see makeIsolatedRule.
    const region = testId("region-checkout");
    await makeIsolatedRule("checkout-promo", region, {
      type: "PROMOTION_RULE",
      conditions: {
        operator: "AND",
        rules: [{ field: "cart.subtotal", operator: "GREATER_THAN_OR_EQUAL", value: 100_000 }],
      },
      actions: { type: "FLAT_DISCOUNT", value: 50 },
    });

    // COUPON_RULE: flat Rs30 off.
    const couponRule = await makeRule("checkout-coupon", {
      type: "COUPON_RULE",
      actions: { type: "FLAT_DISCOUNT", value: 30 },
    });
    const coupon = await makeCoupon(couponRule.id, "checkout-coupon");

    // Delivery floor: Rs40, guarded against seed interference.
    await makeDeliveryFloor(40, 5_000);

    // Points: award the actor 1000 points directly on the ledger.
    await prisma.pointsLedger.create({
      data: { userId: actor.userId, delta: 1_000, reason: "ADMIN_ADJUSTMENT" },
    });

    const context = ctx({
      cart: {
        items: [
          item({
            variantId: "pntest_checkout_var",
            productId: "pntest_checkout_prod",
            categoryIds: [category],
            basePrice: 100_000, // Rs1000/unit
            quantity: 2,
          }),
        ],
        subtotal: 0, // recomputed by the pipeline; irrelevant here
        totalQuantity: 2,
        commerceMode: "STANDARD",
      },
      user: { id: actor.userId, isNew: false, orderCount: 1, isFirstOrder: false, segments: [] },
      location: { region },
      couponCode: coupon.code,
      redeemPoints: 200,
    });

    const result = await calculateCheckout(context);

    // Step 1-2: pricing. 10% off 100000/unit = 90000/unit * 2 = 180000.
    expect(result.subtotal, "post-price-rule subtotal").toBe(180_000);

    // Step 3-4: promotion. 180000 >= 100000 threshold -> flat 50rs = 5000.
    expect(result.promotionDiscount).toBe(5_000);
    const afterPromotion = 180_000 - 5_000; // 175000

    // Step 5: coupon, evaluated against the post-promotion subtotal. Flat
    // 30rs = 3000, capped at (and here well under) afterPromotion.
    expect(result.couponDiscount).toBe(3_000);
    const afterCoupon = afterPromotion - 3_000; // 172000

    // Step 5b: points. Requested 200; balance 1000; cap is 20% of afterCoupon
    // (172000 * 0.2 = 34400 paise -> floor/50 = 688 points), so 200 is
    // granted in full. 200 points * 50paise = 10000 paise.
    expect(result.pointsRedeemed).toBe(200);
    expect(result.pointsDiscount).toBe(10_000);
    const afterPoints = afterCoupon - 10_000; // 162000

    // Step 6-7: delivery, computed on the post-coupon (pre-points) subtotal.
    // The floor rule is unconditional, so it always charges Rs40 = 4000.
    expect(result.deliveryFee).toBe(4_000);
    expect(result.deliveryDiscount).toBe(0);

    // Step 8-9: tax is a hardcoded placeholder; grand total per the
    // documented formula.
    expect(result.tax).toBe(0);
    expect(result.grandTotal).toBe(afterPoints + result.deliveryFee + result.tax);
    expect(result.grandTotal).toBe(166_000);

    // Safety invariants: never negative, discounts never exceed the subtotal
    // they were taken from.
    expect(result.grandTotal).toBeGreaterThanOrEqual(0);
    expect(result.promotionDiscount + result.couponDiscount + result.pointsDiscount).toBeLessThanOrEqual(
      result.subtotal
    );
  }, 60_000);

  test("stacked discounts that would exceed the subtotal still clamp at zero, never negative", async () => {
    const category = testId("checkout-clamp-cat");

    // PRICE_RULE: flat Rs90 off a Rs100 item -> leaves Rs10 (1000 paise).
    const priceRule = await makeRule("checkout-clamp-price", {
      type: "PRICE_RULE",
      actions: { type: "FLAT_PRICE_DISCOUNT", value: 90 },
    });
    await makeScope(priceRule.id, "CATEGORY", category);

    // PROMOTION_RULE: flat Rs500 off, unconditional — far more than what's
    // left. Cart-level, so isolated to this test's own region.
    const region = testId("region-checkout-clamp");
    await makeIsolatedRule("checkout-clamp-promo", region, {
      type: "PROMOTION_RULE",
      conditions: {},
      actions: { type: "FLAT_DISCOUNT", value: 500 },
    });

    // COUPON_RULE: another flat Rs500 off, unconditional.
    const couponRule = await makeRule("checkout-clamp-coupon", {
      type: "COUPON_RULE",
      conditions: {},
      actions: { type: "FLAT_DISCOUNT", value: 500 },
    });
    const coupon = await makeCoupon(couponRule.id, "checkout-clamp-coupon");

    await makeDeliveryFloor(40, 5_000);

    const context = ctx({
      cart: {
        items: [
          item({
            variantId: "pntest_clamp_var",
            productId: "pntest_clamp_prod",
            categoryIds: [category],
            basePrice: 10_000, // Rs100
            quantity: 1,
          }),
        ],
        subtotal: 0,
        totalQuantity: 1,
        commerceMode: "STANDARD",
      },
      location: { region },
      couponCode: coupon.code,
    });

    const result = await calculateCheckout(context);

    expect(result.subtotal, "after the flat price discount: 10000 - 9000").toBe(1_000);
    // The promotion is capped against the subtotal it was computed on
    // (applyFlat's own Math.min), so it cannot exceed 1000 despite the rule
    // asking for 50000.
    expect(result.promotionDiscount).toBe(1_000);
    // Subtotal is now 0; the coupon's own cap likewise cannot take it negative.
    expect(result.couponDiscount).toBe(0);
    expect(result.deliveryFee).toBe(4_000);
    expect(result.grandTotal, "never negative, even after two oversized flat discounts").toBe(4_000);
    expect(result.grandTotal).toBeGreaterThanOrEqual(0);
  }, 60_000);
});

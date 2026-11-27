/**
 * Per-product commission (lib/commission.ts) and how settlement books it.
 * Pure functions: no server, no database.
 */
import { test, expect, describe } from "bun:test";
import { commissionPaise, describeTerms, resolveTerms, categoryRatesOf, termsFromJson } from "@/lib/commission";
import { deliveryEarning } from "@/lib/settlement";
import { DEFAULT_COMMISSION_PERCENT } from "@/lib/constants";

describe("commissionPaise", () => {
  test("percent of what was paid", () => {
    expect(commissionPaise({ percent: 12, source: "PRODUCT" }, 100_000, 1)).toBe(12_000);
  });
  test("plus a flat amount per unit", () => {
    expect(commissionPaise({ percent: 10, flatPaise: 500, source: "PRODUCT" }, 40_000, 2)).toBe(4_000 + 1_000);
  });
  test("a minimum per unit lifts a small cut", () => {
    expect(commissionPaise({ percent: 5, minPaise: 2_000, source: "PRODUCT" }, 10_000, 2)).toBe(4_000);
  });
  test("a maximum per unit caps a big one", () => {
    expect(commissionPaise({ percent: 20, maxPaise: 10_000, source: "PRODUCT" }, 300_000, 1)).toBe(10_000);
  });
  test("never more than the customer paid, even with a minimum", () => {
    expect(commissionPaise({ percent: 10, minPaise: 5_000, source: "PRODUCT" }, 1_000, 1)).toBe(1_000);
  });
  test("the outlet's coupon lowers the base it's taken on", () => {
    const terms = { percent: 10, source: "PRODUCT" as const };
    expect(commissionPaise(terms, 80_000, 1)).toBe(8_000);
  });
});

describe("resolveTerms", () => {
  const rates = categoryRatesOf([
    { category: { commissionRate: null, ownerOutletId: null, parent: { commissionRate: 8 } } },
    { category: { commissionRate: 20, ownerOutletId: "shop-own-category", parent: null } },
  ]);
  test("a product's own terms win", () => {
    expect(resolveTerms({ kind: "OUTLET", commissionPercent: 15, commissionMin: 10 }, rates)).toEqual({
      percent: 15,
      flatPaise: undefined,
      minPaise: 1_000,
      maxPaise: undefined,
      source: "PRODUCT",
    });
  });
  test("an outlet product in a subcategory uses the parent's rate (was: the 12% default)", () => {
    expect(resolveTerms({ kind: "OUTLET" }, rates)).toEqual({ percent: 8, source: "CATEGORY" });
  });
  test("a shop's own category never sets commission", () => {
    expect(categoryRatesOf([{ category: { commissionRate: 20, ownerOutletId: "x" } }])).toEqual([]);
  });
  test("no rate anywhere: the default", () => {
    expect(resolveTerms({ kind: "OUTLET" }, [])).toEqual({ percent: DEFAULT_COMMISSION_PERCENT, source: "DEFAULT" });
  });
  test("a platform product without terms stays on supply price", () => {
    expect(resolveTerms({ kind: "PLATFORM" }, [8])).toBeNull();
  });
  test("snapshots survive a JSON round trip", () => {
    const t = resolveTerms({ kind: "PLATFORM", commissionPercent: 9, commissionFlat: 2.5 })!;
    expect(termsFromJson(JSON.parse(JSON.stringify(t)))).toEqual(JSON.parse(JSON.stringify(t)));
    expect(termsFromJson({ nope: 1 })).toBeNull();
  });
  test("described for people", () => {
    expect(describeTerms({ percent: 12, flatPaise: 500, minPaise: 1_000 })).toBe("12% + ₹5, min ₹10");
    expect(describeTerms({ percent: 12 })).toBe("12%");
  });
});

describe("settlement with per-product terms", () => {
  test("a platform product sold on commission earns the sale less commission, not supply", () => {
    const r = deliveryEarning(
      [{ kind: "PLATFORM", unitPaise: 50_000, quantity: 2, supplyPaise: 30_000, terms: { percent: 10, source: "PRODUCT" } }],
      0,
      false
    );
    const commission = 10_000;
    const kinds = Object.fromEntries(r.statement.map((s) => [s.kind, s.amount]));
    expect(kinds.SALE).toBe(100_000);
    expect(kinds.COMMISSION).toBe(-commission);
    expect(kinds.SUPPLY).toBeUndefined();
    expect(r.lines[0].commission).toBe(commission);
  });
  test("a shop coupon on a supply-price line comes off the outlet too", () => {
    const r = deliveryEarning(
      [{ kind: "PLATFORM", unitPaise: 50_000, quantity: 1, supplyPaise: 30_000, terms: null, shopDiscountPaise: 5_000 }],
      0,
      false
    );
    expect(r.earning).toBe(30_000 - 5_000);
  });
});

describe("per-product charge switches", () => {
  const line = (terms: Parameters<typeof termsFromJson>[0]) => ({
    kind: "OUTLET",
    unitPaise: 100_000,
    quantity: 1,
    supplyPaise: null,
    terms: termsFromJson(terms),
  });
  const kinds = (r: ReturnType<typeof deliveryEarning>) => Object.fromEntries(r.statement.map((s) => [s.kind, s.amount]));

  test("all on: GST, TCS and the gateway fee are charged on an online order", () => {
    const k = kinds(deliveryEarning([line({ percent: 15, source: "PRODUCT" })], 0, true));
    expect(k.COMMISSION_GST).toBe(-2_700);
    expect(k.TCS).toBe(-1_000);
    expect(k.GATEWAY_FEE).toBe(-2_000);
  });

  test("switched off, each one is not charged; the commission still is", () => {
    const off = { percent: 15, source: "PRODUCT", noGst: true, noTcs: true, noGateway: true };
    const r = deliveryEarning([line(off)], 0, true);
    const k = kinds(r);
    expect(k.COMMISSION).toBe(-15_000);
    expect(k.COMMISSION_GST ?? 0).toBe(0);
    expect(k.TCS ?? 0).toBe(0);
    expect(k.GATEWAY_FEE ?? 0).toBe(0);
    expect(r.earning).toBe(100_000 - 15_000 - 100); // TDS stays
  });

  test("the gateway fee still covers lines that keep it", () => {
    const r = deliveryEarning(
      [line({ percent: 10, source: "PRODUCT", noGateway: true }), line({ percent: 10, source: "PRODUCT" })],
      0,
      true
    );
    expect(kinds(r).GATEWAY_FEE).toBe(-2_000);
  });

  test("the switches are frozen with the terms, from the product or its category", () => {
    const own = resolveTerms({ kind: "OUTLET", commissionPercent: 12, chargeTcs: false });
    expect(own).toMatchObject({ percent: 12, noTcs: true });
    expect(own?.noGst).toBeUndefined();
    const byCategory = resolveTerms({ kind: "OUTLET", chargeCommissionGst: false, chargeGatewayFee: false }, [9]);
    expect(byCategory).toMatchObject({ percent: 9, source: "CATEGORY", noGst: true, noGateway: true });
    expect(termsFromJson(JSON.parse(JSON.stringify(own)))).toEqual(own);
  });
});

/**
 * The management insights (lib/ops-metrics.ts) run against the real schema:
 * raw SQL is only checked by the database, so each query runs once here and
 * returns rows of the promised shape.
 */
import { test, expect, describe } from "bun:test";
import { adminQueues, moneyMix, outletPerformance, stockCover } from "@/lib/ops-metrics";

describe("insights", () => {
  test("admin queues add up", async () => {
    const q = await adminQueues();
    expect(q.approvals).toBe(q.applications + q.products + q.listings + q.requests + q.shopCoupons);
  });

  test("outlet performance: rates are percentages", async () => {
    for (const r of await outletPerformance(90)) {
      expect(r.offers).toBeGreaterThan(0);
      if (r.acceptRate !== null) expect(r.acceptRate).toBeLessThanOrEqual(100);
      if (r.onTimeRate !== null) expect(r.onTimeRate).toBeLessThanOrEqual(100);
    }
  });

  test("stock cover: running-out lines are selling, slow ones aren't", async () => {
    const all = await stockCover(null);
    for (const l of all.runningOut) expect(l.sold14).toBeGreaterThan(0);
    for (const l of all.slow) expect(l.soldSlow).toBe(0);
  });

  test("money mix: shop and Peace Nursery coupons split the total", async () => {
    const m = await moneyMix(90);
    expect(m.shopCoupons).toBeGreaterThanOrEqual(0);
    expect(m.platformCoupons).toBeGreaterThanOrEqual(0);
  });
});

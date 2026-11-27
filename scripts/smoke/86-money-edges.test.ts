/**
 * Money edge cases, mostly as pure functions (no server needed):
 * 1. a line's paid value doesn't change when its shop coupon's funding moves
 *    (reassign sets outletDiscount = 0; shopCouponDiscount stays);
 * 2. a split cash-on-delivery refund: uncollected cash is waived, collected
 *    cash is owed back — never dropped;
 * 3. two refunds at once on one order see each other (row lock);
 * 4. a partial cancel below a coupon's minimum claws its discount back;
 * 6. rule schedules round-trip as India time, whatever the process TZ.
 * Rows are created under the pntest_ namespace and removed in afterAll.
 */

import { test, expect, describe, afterAll } from "bun:test";
import { prisma } from "@/lib/prisma";
import { clawbackPaise, couponClawbackTarget, couponMinPaise, issueRefund, linesValuePaise, planCodRefund } from "@/lib/refunds";
import { fromDatetimeLocal, istDay, istDayStart, toDatetimeLocal } from "@/lib/datetime";
import { testEmail, testId } from "../harness/env";

describe("1. paid value ignores who funds the shop coupon", () => {
  // Two ₹100 lines, ₹20 shop coupon on A; the customer paid ₹180.
  const order = { total: 180, deliveryFee: 0 };
  const before = [
    { id: "a", total: 100, outletDiscount: 20, shopCouponDiscount: 20 },
    { id: "b", total: 100, outletDiscount: 0, shopCouponDiscount: 0 },
  ];
  const moved = [{ ...before[0], outletDiscount: 0 }, before[1]];

  test("A is worth ₹80 before and after it moves outlet", () => {
    expect(linesValuePaise(order, before, ["a"])).toBe(8000);
    expect(linesValuePaise(order, moved, ["a"])).toBe(8000);
    expect(linesValuePaise(order, moved, ["b"])).toBe(10000);
  });

  test("callers without the new column still read outletDiscount", () => {
    const old = before.map(({ id, total, outletDiscount }) => ({ id, total, outletDiscount }));
    expect(linesValuePaise(order, old, ["a"])).toBe(8000);
  });
});

describe("2. split COD refund", () => {
  test("this delivery not collected yet: the rider collects less", () => {
    expect(planCodRefund({ amountPaise: 10000, uncollectedPaise: 10000, collection: null, refundablePaise: 0 })).toEqual({
      waive: 10000,
      gateway: 0,
      manual: 0,
    });
  });

  test("this delivery's cash was collected: owed back by hand, not waived off another delivery", () => {
    // A collected ₹100 in notes; B still owes ₹100 at the door.
    expect(
      planCodRefund({ amountPaise: 10000, uncollectedPaise: 0, collection: { online: false }, refundablePaise: 0 })
    ).toEqual({ waive: 0, gateway: 0, manual: 10000 });
  });

  test("collected by UPI: back through the gateway, the excess by hand", () => {
    expect(
      planCodRefund({ amountPaise: 10000, uncollectedPaise: 0, collection: { online: true }, refundablePaise: 6000 })
    ).toEqual({ waive: 0, gateway: 6000, manual: 4000 });
  });

  test("nothing collected anywhere: nothing owed", () => {
    expect(planCodRefund({ amountPaise: 10000, uncollectedPaise: 3000, collection: null, refundablePaise: 0 })).toEqual({
      waive: 3000,
      gateway: 0,
      manual: 0,
    });
  });

  test("more than is left to collect, cash collected elsewhere: the rest is owed, not dropped", () => {
    const plan = planCodRefund({ amountPaise: 10000, uncollectedPaise: 3000, collection: { online: false }, refundablePaise: 0 });
    expect(plan).toEqual({ waive: 3000, gateway: 0, manual: 7000 });
  });
});

describe("4. coupon minimum after a partial cancel", () => {
  const conditions = { operator: "AND", rules: [{ field: "cart.subtotal", operator: "GREATER_THAN_OR_EQUAL", value: 50000 }] };

  test("minimum read from the rule", () => {
    expect(couponMinPaise(conditions)).toBe(50000);
    expect(couponMinPaise({})).toBeNull();
  });

  test("still above the minimum: nothing taken back", () => {
    expect(couponClawbackTarget([{ minPaise: 50000, basePaise: 60000, discountPaise: 6000 }])).toBe(0);
  });

  test("below it: the discount on what's left comes off this refund, capped at the refund", () => {
    const target = couponClawbackTarget([{ minPaise: 50000, basePaise: 30000, discountPaise: 3000 }]);
    expect(target).toBe(3000);
    expect(clawbackPaise(27000, target, 0)).toBe(3000);
    expect(clawbackPaise(2000, target, 0)).toBe(2000); // the other ₹10 on the next refund
    expect(clawbackPaise(5000, target, 2000)).toBe(1000);
    expect(clawbackPaise(5000, target, 3000)).toBe(0); // never twice
  });

  test("the rest cancelled too: what was taken back is given back", () => {
    expect(clawbackPaise(27000, couponClawbackTarget([{ minPaise: 50000, basePaise: 0, discountPaise: 0 }]), 3000)).toBe(-3000);
  });
});

describe("6. rule schedule in India time", () => {
  test("renders and reads back the same instant", () => {
    const at = new Date("2026-12-01T04:00:00Z"); // 09:30 IST
    expect(toDatetimeLocal(at)).toBe("2026-12-01T09:30");
    expect(fromDatetimeLocal("2026-12-01T09:30")?.toISOString()).toBe(at.toISOString());
    expect(fromDatetimeLocal(toDatetimeLocal(at))?.getTime()).toBe(at.getTime()); // no 5h30 drift per save
    expect(fromDatetimeLocal("")).toBeNull();
    expect(fromDatetimeLocal("nonsense")).toBeNull();
  });

  test("days are India's", () => {
    expect(istDay(new Date("2026-11-30T19:00:00Z"))).toBe("2026-12-01"); // 00:30 IST
    expect(istDayStart(new Date("2026-11-30T19:00:00Z")).toISOString()).toBe("2026-11-30T18:30:00.000Z");
    expect(istDayStart(new Date("2026-11-30T19:00:00Z"), 1).toISOString()).toBe("2026-11-29T18:30:00.000Z");
  });
});

let userId = "";
afterAll(async () => {
  if (!userId) return;
  await prisma.order.deleteMany({ where: { userId } });
  await prisma.user.delete({ where: { id: userId } });
});

describe("1 + 3, against the database", () => {
  test("a new line snapshots its shop coupon; a reassign's reset doesn't touch it", async () => {
    const user = await prisma.user.create({ data: { email: testEmail("money"), name: testId("money") } });
    userId = user.id;
    const variant = await prisma.productVariant.findFirst({ select: { id: true } });
    if (!variant) return; // empty database: nothing to hang a line on
    const order = await prisma.order.create({
      data: { orderNumber: testId("ord"), userId, subtotal: 200, total: 180, couponDiscount: 20 },
    });
    const item = await prisma.orderItem.create({
      data: { orderId: order.id, variantId: variant.id, name: "x", sku: "x", price: 100, effectivePrice: 100, quantity: 1, total: 100, outletDiscount: 20 },
    });
    expect(Number(item.shopCouponDiscount)).toBe(20);
    const moved = await prisma.orderItem.update({ where: { id: item.id }, data: { outletDiscount: 0 } });
    expect(Number(moved.shopCouponDiscount)).toBe(20);
  });

  test("two refunds at once on a COD order: the second sees the first", async () => {
    if (!userId) return;
    const order = await prisma.order.create({
      data: { orderNumber: testId("ord"), userId, subtotal: 150, total: 150, status: "CONFIRMED" },
    });
    await prisma.payment.create({ data: { orderId: order.id, amount: 150, method: "COD", status: "PENDING" } });
    await Promise.all([
      issueRefund({ orderId: order.id, amountPaise: 10000, reason: testId("r1") }),
      issueRefund({ orderId: order.id, amountPaise: 10000, reason: testId("r2") }),
    ]);
    const cod = await prisma.payment.findFirstOrThrow({ where: { orderId: order.id } });
    expect(Number(cod.amount)).toBe(0);
    const rows = await prisma.refund.findMany({ where: { orderId: order.id } });
    const sum = (s: string) => rows.filter((r) => r.status === s).reduce((t, r) => t + Number(r.amount), 0);
    // Without the lock both would read ₹150 and leave ₹50 to collect.
    expect(sum("NONE_DUE")).toBe(200);
    expect(sum("FAILED")).toBe(0); // nothing was ever collected: nothing owed back
  });
});

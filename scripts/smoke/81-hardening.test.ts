/**
 * The money/state fixes from the platform review, driven in-process:
 * - safeNext refuses every way a `next` can leave the site
 * - the router refuses lines no longer on sale (archived, rejected, size off)
 * - releaseOrderBenefits gives back coupon uses exactly once
 * - the reservation sweep can't cancel an order a payment just confirmed
 *
 * Rows are namespaced and owned by this file's actor; afterAll removes them.
 */
import { test, expect, beforeAll, afterAll, describe } from "bun:test";
import { prisma } from "@/lib/prisma";
import { testId, NS } from "../harness/env";
import { makeActor, destroyActor, makeDelivery, type Actor } from "../harness/session";
import { safeNext, RESERVATION_TIMEOUT_MINUTES } from "@/lib/constants";
import { route } from "@/lib/routing";
import type { Coverage } from "@/lib/coverage";
import { releaseOrderBenefits } from "@/lib/order-status";
import { sweepStaleReservations } from "@/lib/inventory-reservation";

let actor: Actor;
let outletId: string;
const ruleIds: string[] = [];

beforeAll(async () => {
  actor = await makeActor("hardening");
  const outlet = await prisma.outlet.create({
    data: {
      name: testId("hard-out"),
      slug: testId("hard-out").toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      status: "ACTIVE",
      addressLine1: "1 Test Lane",
      city: "Testville",
      state: "TS",
      pincode: "000000",
    },
    select: { id: true },
  });
  outletId = outlet.id;
}, 60_000);

afterAll(async () => {
  if (actor) await destroyActor(actor);
  if (ruleIds.length) await prisma.commerceRule.deleteMany({ where: { id: { in: ruleIds } } });
  if (outletId) await prisma.outlet.delete({ where: { id: outletId } }).catch(() => {});
}, 60_000);

async function makeOrder(status: string, inventoryStatus: string, createdAt = new Date()) {
  const order = await prisma.order.create({
    data: {
      orderNumber: testId("hard").toUpperCase(),
      userId: actor.userId,
      subtotal: 100,
      total: 100,
      status,
      inventoryStatus,
      createdAt,
    },
    select: { id: true },
  });
  await makeDelivery(order.id, outletId);
  return order.id;
}

describe("safeNext", () => {
  test.each([
    ["/rider", "/rider"],
    ["/account/orders?page=2#x", "/account/orders?page=2#x"],
    ["//evil.com", "/"],
    ["/\\evil.com", "/"],
    ["/\t/evil.com", "/"],
    ["/\n/evil.com", "/"],
    ["https://evil.com", "/"],
    ["", "/"],
  ])("%j -> %j", (input, expected) => {
    expect(safeNext(input)).toBe(expected);
  });
});

describe("router", () => {
  test("a line no longer on sale is unavailable, whatever the stock", async () => {
    const plan = await route(
      [
        {
          variantId: "withdrawn",
          quantity: 1,
          isBundle: false,
          unitPrice: 10_000,
          productName: "Archived Fern",
          product: { kind: "PLATFORM", ownerOutletId: null, deliveryRestriction: "NONE" },
          sellable: false,
        },
      ],
      { pincode: "000000", local: [], courier: [] } as unknown as Coverage
    );
    expect(plan.groups).toHaveLength(0);
    expect(plan.unavailable).toEqual([{ variantId: "withdrawn", productName: "Archived Fern", reason: "No longer sold" }]);
  });
});

describe("releaseOrderBenefits", () => {
  test("returns a coupon use once, however often it runs", async () => {
    const orderId = await makeOrder("CANCELLED", "RELEASED");
    const rule = await prisma.commerceRule.create({
      data: {
        name: `${NS}hard-coupon`,
        slug: testId("hard-coupon"),
        type: "COUPON_RULE",
        status: "ACTIVE",
        conditions: {},
        actions: {},
        visibility: "COUPON_REQUIRED",
        usageLimit: 5,
        usedCount: 1,
      },
    });
    ruleIds.push(rule.id);
    const code = await prisma.couponCode.create({ data: { code: testId("HARD").toUpperCase(), ruleId: rule.id } });
    await prisma.couponRedemption.create({ data: { couponCodeId: code.id, userId: actor.userId, orderId, amount: 10 } });

    await Promise.all([releaseOrderBenefits(orderId), releaseOrderBenefits(orderId)]);
    await releaseOrderBenefits(orderId);

    const after = await prisma.commerceRule.findUniqueOrThrow({ where: { id: rule.id } });
    expect(after.usedCount, "one redemption, returned exactly once").toBe(0);
    expect(await prisma.couponRedemption.count({ where: { orderId } })).toBe(0);
  });
});

describe("reservation sweep", () => {
  const stale = () => new Date(Date.now() - (RESERVATION_TIMEOUT_MINUTES + 5) * 60_000);

  test("cancels a stale unpaid order", async () => {
    const orderId = await makeOrder("PENDING", "RESERVED", stale());
    await sweepStaleReservations(500);
    const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    expect(order.status).toBe("CANCELLED");
    expect(order.inventoryStatus).toBe("RELEASED");
  });

  test("leaves an order a payment confirmed first alone", async () => {
    // What confirmCheckoutPayment leaves behind just before the sweep reads it.
    const orderId = await makeOrder("CONFIRMED", "RESERVED", stale());
    await sweepStaleReservations(500);
    const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    expect(order.status, "a paid order must never be cancelled by the sweep").toBe("CONFIRMED");
    expect(order.inventoryStatus, "and its stock must not go back on sale").toBe("RESERVED");
  });
});

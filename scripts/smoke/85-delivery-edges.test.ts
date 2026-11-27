/**
 * Delivery edge cases (lib/deliveries.ts), in-process against the database:
 *
 * - a failed delivery can be reassigned; its stock goes back to the first
 *   outlet, the rider and customer are told
 * - an assign the chosen outlet can't take (no stock) changes nothing
 * - two operators assigning the same hold at once: exactly one wins
 * - a commission line re-routes to a partner whose supply price alone would
 *   fail the margin check; a supply-price line does not
 * - a suspended outlet can't accept, and rerouteOutletOffers moves its offers
 * - at payment, a paused outlet, or a partner whose supply price went back to
 *   review, is skipped for the next outlet (never paid ₹0)
 * - a failed delivery left past FAILED_DELIVERY_MAX_HOURS is taken back
 *
 * A private world at a pincode nobody else serves: A (own), B and C
 * (partners), all local with cash on delivery. Orders are COD, so no gateway
 * is involved; Next's cache calls are stubbed. Everything is pntest_ and
 * removed in afterAll.
 */

import { test, expect, mock, describe, beforeAll, afterAll } from "bun:test";

// revalidatePath/updateTag need a Next request; there is none in-process.
mock.module("next/cache", () => ({
  revalidatePath: () => {},
  revalidateTag: () => {},
  updateTag: () => {},
  unstable_cache: <T,>(fn: T) => fn,
}));

const { prisma } = await import("@/lib/prisma");
const deliveries = await import("@/lib/deliveries");
const { FAILED_DELIVERY_MAX_HOURS } = await import("@/lib/constants");
const { makeActor, destroyActor } = await import("../harness/session");
const { testId } = await import("../harness/env");

const PIN = "799957";

let customer: Awaited<ReturnType<typeof makeActor>>;
let rider: Awaited<ReturnType<typeof makeActor>>;
let addressId = "";
const outletIds: string[] = [];
const productIds: string[] = [];
let A = "";
let B = "";
let C = "";
/** P: everyone lists it, B and C at a viable supply price. M: B's price leaves no margin. */
const v = { p: "", m: "" };

async function makeOutlet(label: string, type: "OWN" | "PARTNER") {
  const name = testId(label);
  const outlet = await prisma.outlet.create({
    data: {
      name,
      slug: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      type,
      status: "ACTIVE",
      codEnabled: true,
      addressLine1: "1 Test Row",
      city: "Testpur",
      state: "Jharkhand",
      pincode: PIN,
      serviceAreas: { create: { name: "Test area", mode: "PINCODES", pincodes: [PIN], etaDaysMin: 1, etaDaysMax: 2 } },
    },
    select: { id: true },
  });
  outletIds.push(outlet.id);
  return outlet.id;
}

async function makeVariant(label: string, stock: Array<{ outletId: string; available: number; supplyPrice?: number }>) {
  const slug = testId(label).toLowerCase();
  const product = await prisma.product.create({
    data: {
      name: slug,
      slug,
      status: "PUBLISHED",
      kind: "PLATFORM",
      variants: { create: { name: "M", sku: slug.toUpperCase(), price: 500 } },
    },
    include: { variants: true },
  });
  productIds.push(product.id);
  for (const s of stock) {
    await prisma.inventory.create({ data: { variantId: product.variants[0].id, ...s } });
  }
  return product.variants[0].id;
}

/** A ₹500 COD order of one line, its delivery at `outletId` in `status`, stock taken there. */
async function makeOrder(
  label: string,
  variantId: string,
  outletId: string | null,
  status: string,
  opts: { commission?: boolean; captured?: boolean; riderId?: string } = {}
) {
  const captured = opts.captured ?? true;
  const order = await prisma.order.create({
    data: {
      orderNumber: testId(label),
      userId: customer.userId,
      addressId,
      subtotal: 500,
      total: 500,
      status: "CONFIRMED",
      inventoryStatus: outletId ? (captured ? "CAPTURED" : "RESERVED") : "CAPTURED",
      payments: { create: { amount: 500, currency: "INR", status: "PENDING", method: "COD" } },
    },
    select: { id: true },
  });
  const delivery = await prisma.delivery.create({
    data: {
      orderId: order.id,
      outletId,
      mode: "LOCAL",
      status,
      etaDaysMin: 1,
      etaDaysMax: 2,
      riderId: opts.riderId,
      offerExpiresAt: new Date(Date.now() + 3_600_000),
      holdExpiresAt: outletId ? null : new Date(Date.now() + 3_600_000),
    },
    select: { id: true },
  });
  const item = await prisma.orderItem.create({
    data: {
      orderId: order.id,
      variantId,
      name: label,
      sku: label.toUpperCase(),
      price: 500,
      effectivePrice: 500,
      quantity: 1,
      total: 500,
      outletId,
      deliveryId: delivery.id,
      kind: "PLATFORM",
      ...(opts.commission ? { commissionTerms: { percent: 10, source: "PRODUCT" } } : {}),
    },
    select: { id: true },
  });
  if (outletId) {
    await prisma.$transaction((tx) =>
      deliveries.reserveForDelivery(tx, {
        orderId: order.id,
        deliveryId: delivery.id,
        outletId,
        captured,
        lines: [{ variantId, quantity: 1, productName: label }],
      })
    );
  }
  return { orderId: order.id, deliveryId: delivery.id, itemId: item.id };
}

const stockAt = (variantId: string, outletId: string) =>
  prisma.inventory.findUniqueOrThrow({
    where: { variantId_outletId: { variantId, outletId } },
    select: { available: true, reserved: true },
  });

const lineOf = (itemId: string) =>
  prisma.orderItem.findUniqueOrThrow({
    where: { id: itemId },
    select: { outletId: true, supplyPrice: true, cancelledAt: true, delivery: { select: { id: true, status: true } } },
  });

const statusOf = async (deliveryId: string) =>
  (await prisma.delivery.findUniqueOrThrow({ where: { id: deliveryId }, select: { status: true } })).status;

beforeAll(async () => {
  [customer, rider] = await Promise.all([makeActor("edge-customer"), makeActor("edge-rider")]);
  A = await makeOutlet("edge-a", "OWN");
  B = await makeOutlet("edge-b", "PARTNER");
  C = await makeOutlet("edge-c", "PARTNER");
  v.p = await makeVariant("edge-p", [
    { outletId: A, available: 20 },
    { outletId: B, available: 20, supplyPrice: 200 },
    { outletId: C, available: 0, supplyPrice: 200 },
  ]);
  v.m = await makeVariant("edge-m", [
    { outletId: A, available: 5 },
    { outletId: B, available: 5, supplyPrice: 490 },
  ]);
  addressId = (
    await prisma.address.create({
      data: {
        userId: customer.userId,
        name: "Edge Customer",
        phone: "9999999999",
        addressLine1: "2 Test Row",
        city: "Testpur",
        state: "Jharkhand",
        pincode: PIN,
      },
    })
  ).id;
}, 60_000);

afterAll(async () => {
  for (const a of [customer, rider]) if (a) await destroyActor(a);
  await prisma.product.deleteMany({ where: { id: { in: productIds } } });
  await prisma.outlet.deleteMany({ where: { id: { in: outletIds } } });
}, 60_000);

describe("admin reassign", () => {
  test("a failed delivery moves; its stock goes back to the first outlet; rider and customer are told", async () => {
    const o = await makeOrder("edge-failed", v.p, A, "DELIVERY_FAILED", { riderId: rider.userId });
    const [a0, b0] = [await stockAt(v.p, A), await stockAt(v.p, B)];

    await deliveries.assignDelivery(o.deliveryId, B, customer.userId);

    expect(await statusOf(o.deliveryId)).toBe("REJECTED");
    const line = await lineOf(o.itemId);
    expect(line.outletId).toBe(B);
    expect(line.delivery?.status).toBe("OFFERED");
    expect(Number(line.supplyPrice)).toBe(200);
    expect((await stockAt(v.p, A)).available).toBe(a0.available + 1);
    expect((await stockAt(v.p, B)).available).toBe(b0.available - 1);
    expect(await prisma.notification.count({ where: { userId: rider.userId, title: { contains: "no longer yours" } } })).toBe(1);
    expect(
      await prisma.notification.count({ where: { userId: customer.userId, title: { contains: "is sending" } } })
    ).toBeGreaterThan(0);
  });

  test("an outlet that can't take it (no stock) leaves the delivery exactly as it was", async () => {
    const o = await makeOrder("edge-atomic", v.p, A, "READY");
    const a0 = await stockAt(v.p, A);

    await expect(deliveries.assignDelivery(o.deliveryId, C, customer.userId)).rejects.toThrow();

    expect(await statusOf(o.deliveryId)).toBe("READY");
    expect((await lineOf(o.itemId)).delivery?.id).toBe(o.deliveryId);
    expect(await prisma.delivery.count({ where: { orderId: o.orderId } })).toBe(1);
    expect(await stockAt(v.p, A)).toEqual(a0);
  });

  test("two operators assigning the same hold at once: one wins, stock is taken once", async () => {
    const o = await makeOrder("edge-race", v.p, null, "ON_HOLD");
    const results = await Promise.allSettled([
      deliveries.assignDelivery(o.deliveryId, A, customer.userId),
      deliveries.assignDelivery(o.deliveryId, B, customer.userId),
    ]);
    expect(results.filter((r) => r.status === "fulfilled").length).toBe(1);
    const line = await lineOf(o.itemId);
    expect(line.delivery?.status).toBe("OFFERED");
    expect(await prisma.orderStockMovement.count({ where: { orderId: o.orderId } })).toBe(1);
  });
});

describe("re-routing", () => {
  test("a commission line may go to a partner whose supply price alone has no margin", async () => {
    const o = await makeOrder("edge-commission", v.m, A, "OFFERED", { commission: true });
    expect(await deliveries.rejectDelivery(o.deliveryId, "Out of stock", null)).toBe(true);
    const line = await lineOf(o.itemId);
    expect(line.outletId).toBe(B);
    expect(line.delivery?.status).toBe("OFFERED");
  });

  test("…while a supply-price line with the same price stays on hold", async () => {
    const o = await makeOrder("edge-supply", v.m, A, "OFFERED");
    expect(await deliveries.rejectDelivery(o.deliveryId, "Out of stock", null)).toBe(true);
    expect((await lineOf(o.itemId)).delivery?.status).toBe("ON_HOLD");
  });
});

describe("outlets that stop taking orders", () => {
  test("a suspended outlet can't accept, and its offers move on", async () => {
    const o = await makeOrder("edge-suspend", v.p, B, "OFFERED");
    await prisma.outlet.update({ where: { id: B }, data: { status: "SUSPENDED" } });
    try {
      await expect(deliveries.acceptDelivery(o.deliveryId, B)).rejects.toThrow();
      expect(await deliveries.rerouteOutletOffers(B, "Store suspended")).toBeGreaterThanOrEqual(1);
      expect(await statusOf(o.deliveryId)).toBe("REJECTED");
      const line = await lineOf(o.itemId);
      expect(line.outletId).toBe(A);
      expect(line.delivery?.status).toBe("OFFERED");
    } finally {
      await prisma.outlet.update({ where: { id: B }, data: { status: "ACTIVE" } });
    }
  });

  test("at payment, a paused outlet is skipped for the next one", async () => {
    const o = await makeOrder("edge-paused", v.p, B, "AWAITING_PAYMENT", { captured: false });
    await prisma.outlet.update({ where: { id: B }, data: { pausedUntil: new Date(Date.now() + 3_600_000) } });
    try {
      await deliveries.offerDeliveries(o.orderId);
      expect(await statusOf(o.deliveryId)).toBe("REJECTED");
      expect((await lineOf(o.itemId)).outletId).toBe(A);
    } finally {
      await prisma.outlet.update({ where: { id: B }, data: { pausedUntil: null } });
    }
  });

  test("a partner whose supply price went back to review is never frozen at ₹0", async () => {
    const o = await makeOrder("edge-pending", v.p, B, "AWAITING_PAYMENT", { captured: false });
    const where = { variantId_outletId: { variantId: v.p, outletId: B } };
    await prisma.inventory.update({ where, data: { listingStatus: "PENDING" } });
    try {
      await deliveries.offerDeliveries(o.orderId);
      const closed = await prisma.delivery.findUniqueOrThrow({ where: { id: o.deliveryId }, select: { status: true, closeReason: true } });
      expect(closed.status).toBe("REJECTED");
      expect(closed.closeReason).toContain("no approved supply price");
      const line = await lineOf(o.itemId);
      expect(line.outletId).toBe(A);
      expect(line.supplyPrice).toBeNull(); // A is Peace Nursery's own: nobody to pay
    } finally {
      await prisma.inventory.update({ where, data: { listingStatus: "APPROVED" } });
    }
  });
});

describe("the clock", () => {
  test(`a failed delivery left over ${FAILED_DELIVERY_MAX_HOURS}h is taken back: stock back, line cancelled`, async () => {
    const o = await makeOrder("edge-stale-failed", v.p, A, "DELIVERY_FAILED");
    const a0 = await stockAt(v.p, A);
    const failedAt = new Date(Date.now() - (FAILED_DELIVERY_MAX_HOURS + 1) * 3_600_000);
    await prisma.$executeRaw`UPDATE "Delivery" SET "updatedAt" = ${failedAt} WHERE id = ${o.deliveryId}`;

    const result = await deliveries.expireDeliveryDeadlines(100);

    expect(result.returned).toBeGreaterThanOrEqual(1);
    expect(await statusOf(o.deliveryId)).toBe("CANCELLED");
    expect((await lineOf(o.itemId)).cancelledAt).not.toBeNull();
    expect((await stockAt(v.p, A)).available).toBe(a0.available + 1);
  });

  test("a fresh failed delivery is left alone", async () => {
    const o = await makeOrder("edge-fresh-failed", v.p, A, "DELIVERY_FAILED");
    await deliveries.expireDeliveryDeadlines(100);
    expect(await statusOf(o.deliveryId)).toBe("DELIVERY_FAILED");
  });
});

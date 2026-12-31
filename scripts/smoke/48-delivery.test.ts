/**
 * Phase 4: riders, OTP, proof, failed delivery, cash on delivery and the
 * courier AWB (docs/MARKETPLACE_PLAN.md §7, §8.4, §9.4; PRD §17.3 "failed
 * delivery and refund").
 *
 * A private world at a pincode nobody else serves: one own outlet A with an
 * owner, a staff member and a rider; a rider who belongs nowhere; a
 * customer. Orders are placed cash-on-delivery over HTTP, the outlet works
 * them through its panel actions and the rider through /rider's actions.
 *
 * Everything is created under the pntest_ namespace and removed in afterAll.
 */

import { test, expect, beforeAll, afterAll, describe } from "bun:test";
import { prisma } from "@/lib/prisma";
import { callAction, isUnauthorized } from "../harness/action";
import { renderCheck } from "../harness/render";
import { fileIp } from "../harness/net";
import { makeActor, destroyActor, type Actor } from "../harness/session";
import { testId } from "../harness/env";

const IP = fileIp(import.meta.url);
const PIN = "799992";
const ORDERS = "lib/actions/outlet-orders.ts";
const RIDER = "lib/actions/rider.ts";

let owner: Actor;
let staff: Actor;
let rider: Actor;
let stranger: Actor;
let customer: Actor;

let A = { id: "", slug: "" };
let marketId = "";
let productId = "";
let ruleId = "";
let variantId = "";
let addressId = "";

const as = (actor: Actor) => ({ cookie: actor.cookie, ip: IP });

async function fillCart(quantity = 1) {
  const cart = await prisma.cart.upsert({
    where: { userId: customer.userId },
    create: { userId: customer.userId },
    update: {},
  });
  await prisma.cartItem.deleteMany({ where: { cartId: cart.id } });
  await prisma.cartItem.create({ data: { cartId: cart.id, variantId, quantity } });
}

async function placeCod() {
  await fillCart();
  return callAction("lib/actions/payments.ts", "initiatePayment", [{ addressId, paymentMethod: "COD" }], as(customer));
}

/** The checkout quote's COD verdict for the cart at the test address. */
async function codQuote() {
  await fillCart();
  const quote = await callAction("lib/actions/commerce.ts", "calculateCartTotalForAddress", [addressId], as(customer));
  expect(quote.error, quote.raw.slice(0, 300)).toBeNull();
  const plan = (quote.value as { plan?: { codAvailable: boolean; codBlockedBy: string[] } }).plan;
  return { codAvailable: plan?.codAvailable, blockedBy: plan?.codBlockedBy.length };
}

const delivery = (id: string) => prisma.delivery.findUniqueOrThrow({ where: { id } });
const stock = () =>
  prisma.inventory.findUniqueOrThrow({
    where: { variantId_outletId: { variantId, outletId: A.id } },
    select: { available: true, reserved: true },
  });

/** A COD order for one plant, accepted and packed, with the rider on it. */
async function readyDelivery() {
  const placed = await placeCod();
  expect(placed.error, placed.raw.slice(0, 300)).toBeNull();
  expect((placed.value as { error?: string }).error).toBeUndefined();
  const order = await prisma.order.findFirstOrThrow({
    where: { userId: customer.userId },
    orderBy: { createdAt: "desc" },
    include: { deliveries: true },
  });
  const id = order.deliveries[0].id;
  for (const step of [
    () => callAction(ORDERS, "acceptOutletDelivery", [A.slug, id], as(owner)),
    () => callAction(ORDERS, "advanceOutletDelivery", [A.slug, { deliveryId: id, to: "PREPARING" }], as(staff)),
    () => callAction(ORDERS, "advanceOutletDelivery", [A.slug, { deliveryId: id, to: "READY" }], as(staff)),
    () => callAction(ORDERS, "assignOutletRider", [A.slug, { deliveryId: id, riderId: rider.userId }], as(staff)),
  ]) {
    const r = await step();
    expect(r.error, r.raw.slice(0, 300)).toBeNull();
  }
  return { orderId: order.id, deliveryId: id };
}

beforeAll(async () => {
  [owner, staff, rider, stranger, customer] = await Promise.all([
    makeActor("dlvowner"),
    makeActor("dlvstaff"),
    makeActor("dlvrider"),
    makeActor("dlvstranger"),
    makeActor("dlvcustomer"),
  ]);

  const marketName = testId("dlv-market").toLowerCase();
  marketId = (
    await prisma.market.create({ data: { name: marketName, slug: marketName, pincodes: [PIN], codEnabled: true } })
  ).id;

  const name = testId("dlv-a");
  A = await prisma.outlet.create({
    data: {
      name,
      slug: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      type: "OWN",
      status: "ACTIVE",
      codEnabled: true,
      addressLine1: "1 Test Row",
      city: "Testpur",
      state: "Jharkhand",
      pincode: PIN,
      serviceAreas: {
        create: { name: "Test area", mode: "PINCODES", pincodes: [PIN], etaDaysMin: 1, etaDaysMax: 2 },
      },
    },
    select: { id: true, slug: true },
  });
  ruleId = (
    await prisma.commerceRule.create({
      data: {
        name: `${name} fee`,
        slug: testId("dlv-fee").toLowerCase(),
        type: "DELIVERY_RULE",
        status: "ACTIVE",
        conditions: {},
        actions: { type: "SET_DELIVERY_FEE", value: 40 },
        priority: 100,
        scopes: { create: [{ scopeType: "OUTLET", scopeId: A.id }] },
      },
    })
  ).id;

  for (const [actor, role] of [
    [owner, "OUTLET_OWNER"],
    [staff, "OUTLET_STAFF"],
    [rider, "RIDER"],
  ] as const) {
    const r = await prisma.role.findUniqueOrThrow({ where: { slug: role } });
    await prisma.membership.create({ data: { userId: actor.userId, roleId: r.id, outletId: A.id } });
  }

  const slug = testId("dlv-plant").toLowerCase();
  const product = await prisma.product.create({
    data: {
      name: slug,
      slug,
      status: "PUBLISHED",
      kind: "PLATFORM",
      variants: { create: { name: "M", sku: slug.toUpperCase(), price: 300 } },
    },
    include: { variants: true },
  });
  productId = product.id;
  variantId = product.variants[0].id;
  await prisma.inventory.create({ data: { variantId, outletId: A.id, available: 20 } });

  addressId = (
    await prisma.address.create({
      data: {
        userId: customer.userId,
        name: "Delivery Customer",
        phone: "9999999998",
        addressLine1: "2 Test Row",
        city: "Testpur",
        state: "Jharkhand",
        pincode: PIN,
        isDefault: true,
      },
    })
  ).id;

  // Compile the pages whose actions this tier calls.
  await renderCheck(`/outlet/${A.slug}/orders`, as(owner));
  await renderCheck(`/outlet/${A.slug}/delivery`, as(owner));
  await renderCheck("/rider", as(rider));
  await renderCheck("/checkout", as(customer));
}, 180_000);

afterAll(async () => {
  // The customer first: their orders carry the rider's cash collections.
  for (const a of [customer, owner, staff, rider, stranger]) if (a) await destroyActor(a);
  await prisma.commerceRule.deleteMany({ where: { id: ruleId } });
  await prisma.product.deleteMany({ where: { id: productId } });
  await prisma.outlet.deleteMany({ where: { id: A.id } });
  if (marketId) await prisma.market.delete({ where: { id: marketId } });
}, 60_000);

describe("cash on delivery switch", () => {
  test("COD is refused when the outlet turns it off, and allowed again when it turns it on", async () => {
    const off = await callAction("lib/actions/outlet.ts", "setOutletCod", [A.slug, false], as(owner));
    expect(off.error, off.raw.slice(0, 300)).toBeNull();
    const before = await prisma.order.count({ where: { userId: customer.userId } });
    const refused = await placeCod();
    expect(refused.error, refused.raw.slice(0, 300)).toBeNull();
    expect((refused.value as { error?: string }).error).toContain("Cash on delivery isn't available");
    expect(await prisma.order.count({ where: { userId: customer.userId } })).toBe(before);

    const staffTry = await callAction("lib/actions/outlet.ts", "setOutletCod", [A.slug, true], as(staff));
    expect(isUnauthorized(staffTry)).toBe(true);
    const on = await callAction("lib/actions/outlet.ts", "setOutletCod", [A.slug, true], as(owner));
    expect(on.error, on.raw.slice(0, 300)).toBeNull();
  }, 60_000);

  test("an outlet turns COD off for one product: carts with it must pay online", async () => {
    const OUTLET = "lib/actions/outlet.ts";
    // The dev server compiles the action with the page that uses it.
    await renderCheck(`/outlet/${A.slug}/stock`, as(owner));
    expect(isUnauthorized(await callAction(OUTLET, "setProductCod", [A.slug, variantId, false], as(staff)))).toBe(true);
    const off = await callAction(OUTLET, "setProductCod", [A.slug, variantId, false], as(owner));
    expect(off.error, off.raw.slice(0, 300)).toBeNull();
    try {
      const before = await prisma.order.count({ where: { userId: customer.userId } });
      const refused = await placeCod();
      expect((refused.value as { error?: string }).error).toContain("Cash on delivery isn't available");
      expect(await prisma.order.count({ where: { userId: customer.userId } })).toBe(before);

      // Checkout says which product is the reason.
      expect(await codQuote()).toEqual({ codAvailable: false, blockedBy: 1 });
    } finally {
      const on = await callAction(OUTLET, "setProductCod", [A.slug, variantId, true], as(owner));
      expect(on.error, on.raw.slice(0, 300)).toBeNull();
    }
    expect(await codQuote()).toEqual({ codAvailable: true, blockedBy: 0 });
  }, 60_000);

  test("COD is refused where the market doesn't offer it", async () => {
    await prisma.market.update({ where: { id: marketId }, data: { codEnabled: false } });
    try {
      const refused = await placeCod();
      expect((refused.value as { error?: string }).error).toContain("Cash on delivery isn't available");
    } finally {
      await prisma.market.update({ where: { id: marketId }, data: { codEnabled: true } });
    }
  }, 60_000);
});

describe("a rider's drop", () => {
  let d = { orderId: "", deliveryId: "" };

  test("it can't leave without a rider; only a rider of the outlet can be chosen", async () => {
    const placed = await placeCod();
    expect((placed.value as { error?: string }).error).toBeUndefined();
    const order = await prisma.order.findFirstOrThrow({
      where: { userId: customer.userId },
      orderBy: { createdAt: "desc" },
      include: { deliveries: true },
    });
    const id = order.deliveries[0].id;
    await callAction(ORDERS, "acceptOutletDelivery", [A.slug, id], as(owner));
    await callAction(ORDERS, "advanceOutletDelivery", [A.slug, { deliveryId: id, to: "PREPARING" }], as(staff));
    await callAction(ORDERS, "advanceOutletDelivery", [A.slug, { deliveryId: id, to: "READY" }], as(staff));

    const noRider = await callAction(ORDERS, "advanceOutletDelivery", [A.slug, { deliveryId: id, to: "OUT_FOR_DELIVERY" }], as(staff));
    expect(noRider.error?.message).toContain("Choose the delivery person");
    const wrong = await callAction(ORDERS, "assignOutletRider", [A.slug, { deliveryId: id, riderId: stranger.userId }], as(staff));
    expect(wrong.error?.message).toContain("doesn't deliver for this outlet");
    const right = await callAction(ORDERS, "assignOutletRider", [A.slug, { deliveryId: id, riderId: rider.userId }], as(staff));
    expect(right.error, right.raw.slice(0, 300)).toBeNull();
    d = { orderId: order.id, deliveryId: id };
  }, 90_000);

  test("only the assigned rider can start it; starting makes an OTP", async () => {
    const other = await callAction(RIDER, "startRiderDelivery", [d.deliveryId], as(stranger));
    expect(other.error?.message).toContain("isn't with you");
    const r = await callAction(RIDER, "startRiderDelivery", [d.deliveryId], as(rider));
    expect(r.error, r.raw.slice(0, 300)).toBeNull();
    const row = await delivery(d.deliveryId);
    expect(row.status).toBe("OUT_FOR_DELIVERY");
    expect(row.otp).toMatch(/^\d{4}$/);
    expect(row.attempts).toBe(1);
    const placed = await prisma.order.findUniqueOrThrow({ where: { id: d.orderId } });
    expect(placed.status).toBe("OUT_FOR_DELIVERY");
    // One code per order: the one the customer got on WhatsApp.
    expect(row.otp).toBe(placed.deliveryOtp);
  }, 60_000);

  test("the outlet can't mark its rider's drop delivered", async () => {
    const r = await callAction(ORDERS, "advanceOutletDelivery", [A.slug, { deliveryId: d.deliveryId, to: "DELIVERED" }], as(owner));
    expect(r.error?.message).toContain("isn't next");
  }, 60_000);

  test("a wrong OTP is counted; the right one still needs the cash", async () => {
    const row = await delivery(d.deliveryId);
    const wrongOtp = row.otp === "0000" ? "1111" : "0000";
    const wrong = await callAction(RIDER, "completeRiderDelivery", [d.deliveryId, { otp: wrongOtp, cod: "CASH" }], as(rider));
    expect(wrong.error?.message).toContain("isn't right");
    expect((await delivery(d.deliveryId)).otpTries).toBe(1);

    const noCash = await callAction(RIDER, "completeRiderDelivery", [d.deliveryId, { otp: row.otp! }], as(rider));
    expect(noCash.error?.message).toContain("Collect ₹340");
  }, 60_000);

  test("OTP and cash: delivered, cash with the rider, order paid", async () => {
    const row = await delivery(d.deliveryId);
    const r = await callAction(RIDER, "completeRiderDelivery", [d.deliveryId, { otp: row.otp!, cod: "CASH" }], as(rider));
    expect(r.error, r.raw.slice(0, 300)).toBeNull();
    const done = await prisma.delivery.findUniqueOrThrow({ where: { id: d.deliveryId }, include: { cashCollection: true } });
    expect(done.status).toBe("DELIVERED");
    expect(done.otp).toBeNull();
    expect(Number(done.cashCollection?.amount)).toBe(340);
    expect(done.cashCollection?.mode).toBe("CASH");
    expect(done.cashCollection?.depositedAt).toBeNull();
    const order = await prisma.order.findUniqueOrThrow({ where: { id: d.orderId }, include: { payments: true } });
    expect(order.status).toBe("DELIVERED");
    expect(order.payments[0].status).toBe("CAPTURED");
  }, 60_000);

  test("staff can't confirm the cash; the owner can, once", async () => {
    const byStaff = await callAction(ORDERS, "confirmRiderCash", [A.slug, rider.userId], as(staff));
    expect(isUnauthorized(byStaff)).toBe(true);
    // More came in since the page was opened: count again.
    expect((await callAction(ORDERS, "confirmRiderCash", [A.slug, rider.userId, 1], as(owner))).error?.message ?? "").toContain("count again");
    const byOwner = await callAction(ORDERS, "confirmRiderCash", [A.slug, rider.userId], as(owner));
    expect(byOwner.error, byOwner.raw.slice(0, 300)).toBeNull();
    expect(byOwner.value).toBe(1);
    const again = await callAction(ORDERS, "confirmRiderCash", [A.slug, rider.userId], as(owner));
    expect(again.value).toBe(0);
    const c = await prisma.cashCollection.findUniqueOrThrow({ where: { deliveryId: d.deliveryId } });
    expect(c.depositedAt).not.toBeNull();
    expect(c.confirmedBy).toBe(owner.userId);
  }, 60_000);

  test("a rider can't use the outlet panel's actions", async () => {
    const r = await callAction(ORDERS, "advanceOutletDelivery", [A.slug, { deliveryId: d.deliveryId, to: "PREPARING" }], as(rider));
    expect(isUnauthorized(r)).toBe(true);
  }, 60_000);
});

describe("handing over without the OTP", () => {
  test("a photo outside the proofs folder is refused; a doorstep photo with a reason is accepted", async () => {
    const { deliveryId } = await readyDelivery();
    await callAction(RIDER, "startRiderDelivery", [deliveryId], as(rider));

    const bad = await callAction(
      RIDER,
      "completeRiderDelivery",
      [deliveryId, { proofPhoto: "products/x.jpg", proofReason: "Left with family or security", cod: "CASH" }],
      as(rider)
    );
    expect(bad.error?.message).toContain("add a photo");
    const ok = await callAction(
      RIDER,
      "completeRiderDelivery",
      [deliveryId, { proofPhoto: "proofs/1-door.jpg", proofReason: "Left with family or security", cod: "CASH" }],
      as(rider)
    );
    expect(ok.error, ok.raw.slice(0, 300)).toBeNull();
    const row = await delivery(deliveryId);
    expect(row.status).toBe("DELIVERED");
    expect(row.proofPhoto).toBe("proofs/1-door.jpg");
    expect(row.proofNote).toBe("Left with family or security");
  }, 120_000);

  test("after five wrong OTPs even the right one is refused", async () => {
    const { deliveryId } = await readyDelivery();
    await callAction(RIDER, "startRiderDelivery", [deliveryId], as(rider));
    await prisma.delivery.update({ where: { id: deliveryId }, data: { otpTries: 5 } });
    const row = await delivery(deliveryId);
    const r = await callAction(RIDER, "completeRiderDelivery", [deliveryId, { otp: row.otp!, cod: "CASH" }], as(rider));
    expect(r.error?.message).toContain("Too many wrong OTPs");
    expect((await delivery(deliveryId)).status).toBe("OUT_FOR_DELIVERY");
  }, 120_000);
});

describe("failed delivery and refund", () => {
  test("fail → send again (new attempt, same code) → fail → take back: stock returned, nothing owed", async () => {
    const { orderId, deliveryId } = await readyDelivery();
    const stockBefore = await stock();
    await callAction(RIDER, "startRiderDelivery", [deliveryId], as(rider));

    const fail = await callAction(RIDER, "failRiderDelivery", [deliveryId, { reason: "Customer not at home" }], as(rider));
    expect(fail.error, fail.raw.slice(0, 300)).toBeNull();
    let row = await delivery(deliveryId);
    expect(row.status).toBe("DELIVERY_FAILED");
    expect(row.failReason).toBe("Customer not at home");
    expect(row.otp).toBeNull();
    // A failed attempt doesn't move the order backwards.
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe("OUT_FOR_DELIVERY");

    const retry = await callAction(ORDERS, "advanceOutletDelivery", [A.slug, { deliveryId, to: "READY" }], as(staff));
    expect(retry.error, retry.raw.slice(0, 300)).toBeNull();
    await callAction(RIDER, "startRiderDelivery", [deliveryId], as(rider));
    row = await delivery(deliveryId);
    expect(row.attempts).toBe(2);
    expect(row.otp).toBe((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).deliveryOtp);

    await callAction(RIDER, "failRiderDelivery", [deliveryId, { reason: "Customer refused the order" }], as(rider));
    const byStaff = await callAction(ORDERS, "returnOutletDelivery", [A.slug, deliveryId], as(staff));
    expect(isUnauthorized(byStaff)).toBe(true);
    const back = await callAction(ORDERS, "returnOutletDelivery", [A.slug, deliveryId], as(owner));
    expect(back.error, back.raw.slice(0, 300)).toBeNull();

    row = await delivery(deliveryId);
    expect(row.status).toBe("CANCELLED");
    expect(row.closeReason).toContain("Customer refused the order");
    expect((await stock()).available).toBe(stockBefore.available + 1);
    const order = await prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      include: { refunds: true, payments: true, items: true },
    });
    expect(order.status).toBe("CANCELLED");
    expect(order.items.every((i) => i.cancelledAt)).toBe(true);
    // Cash on delivery never collected: the refund is recorded, and nothing is due.
    expect(order.refunds.map((r) => [Number(r.amount), r.status])).toEqual([[340, "NONE_DUE"]]);
    expect(Number(order.payments[0].amount)).toBe(0);
  }, 180_000);
});

describe("courier deliveries", () => {
  test("shipping needs the AWB; the courier can send it back; delivered by the outlet", async () => {
    const order = await prisma.order.create({
      data: {
        orderNumber: testId("dlv-courier").toUpperCase().slice(0, 40),
        userId: customer.userId,
        addressId,
        status: "PACKED",
        subtotal: 300,
        total: 300,
        deliveries: { create: { outletId: A.id, mode: "COURIER", status: "READY", etaDaysMin: 4, etaDaysMax: 6 } },
      },
      include: { deliveries: true },
    });
    const id = order.deliveries[0].id;

    const noAwb = await callAction(ORDERS, "advanceOutletDelivery", [A.slug, { deliveryId: id, to: "SHIPPED" }], as(staff));
    expect(noAwb.error?.message).toContain("AWB");
    const noRiderForCourier = await callAction(ORDERS, "assignOutletRider", [A.slug, { deliveryId: id, riderId: rider.userId }], as(staff));
    expect(noRiderForCourier.error?.message).toContain("can't be chosen");

    const ship = await callAction(
      ORDERS,
      "advanceOutletDelivery",
      [A.slug, { deliveryId: id, to: "SHIPPED", trackingNumber: "AWB123456", courierName: "Delhivery" }],
      as(staff)
    );
    expect(ship.error, ship.raw.slice(0, 300)).toBeNull();
    expect((await delivery(id)).trackingNumber).toBe("AWB123456");

    const rto = await callAction(ORDERS, "failOutletDelivery", [A.slug, { deliveryId: id, reason: "Wrong or incomplete address" }], as(staff));
    expect(rto.error, rto.raw.slice(0, 300)).toBeNull();
    expect((await delivery(id)).status).toBe("DELIVERY_FAILED");

    await callAction(ORDERS, "advanceOutletDelivery", [A.slug, { deliveryId: id, to: "READY" }], as(staff));
    await callAction(
      ORDERS,
      "advanceOutletDelivery",
      [A.slug, { deliveryId: id, to: "SHIPPED", trackingNumber: "AWB654321" }],
      as(staff)
    );
    const done = await callAction(ORDERS, "advanceOutletDelivery", [A.slug, { deliveryId: id, to: "DELIVERED" }], as(staff));
    expect(done.error, done.raw.slice(0, 300)).toBeNull();
    const row = await delivery(id);
    expect(row.status).toBe("DELIVERED");
    expect(row.attempts).toBe(2);
  }, 120_000);
});

describe("the rider's app", () => {
  test("renders for a rider and sends the signed-out to sign in", async () => {
    const page = await renderCheck("/rider", as(rider));
    expect(page.kind).toBe("ok");
    const anon = await renderCheck("/rider", { ip: IP });
    expect(anon.kind).toBe("redirect");
  }, 60_000);
});

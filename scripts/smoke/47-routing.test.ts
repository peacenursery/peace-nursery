/**
 * Phase 3: the router, deliveries and what happens after an outlet says no
 * (docs/MARKETPLACE_PLAN.md §6, §15 scenarios 6–8, E2).
 *
 * A private world at a pincode nobody else serves: outlet A (own) and outlet
 * B (partner) both deliver there. Platform plant P1 is stocked at both, P2
 * only at A; B sells its own product O3; P5 sits only at B on a supply
 * price that leaves Peace Nursery no margin.
 *
 * Orders are placed for real over HTTP (cash on delivery, so no gateway is
 * involved), outlets answer through their own panel actions, the clock runs
 * through the cron route, and the payment webhook is signed and replayed.
 *
 * Everything is created under the pntest_ namespace and removed in afterAll.
 */

import crypto from "crypto";
import { test, expect, beforeAll, afterAll, describe } from "bun:test";
import { prisma } from "@/lib/prisma";
import { route } from "@/lib/routing";
import { resolveCoverage } from "@/lib/coverage";
import { callAction, isUnauthorized } from "../harness/action";
import { renderCheck, explain } from "../harness/render";
import { fileIp, pnFetch, pnPostJson } from "../harness/net";
import { makeActor, destroyActor, type Actor } from "../harness/session";
import { testId } from "../harness/env";

const IP = fileIp(import.meta.url);
const PIN = "799991";
const ORDERS = "lib/actions/outlet-orders.ts";

let ownerA: Actor;
let staffA: Actor;
let ownerB: Actor;
let customer: Actor;
let admin: Actor;

const outletIds: string[] = [];
const productIds: string[] = [];
const ruleIds: string[] = [];
let A = { id: "", slug: "" };
let B = { id: "", slug: "" };
let addressId = "";
let marketId = "";
const v = { p1: "", p2: "", o3: "", p5: "" };

async function makeOutlet(label: string, type: "OWN" | "PARTNER", eta: [number, number], fee: number) {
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
      serviceAreas: {
        create: { name: "Test area", mode: "PINCODES", pincodes: [PIN], etaDaysMin: eta[0], etaDaysMax: eta[1] },
      },
    },
    select: { id: true, slug: true },
  });
  outletIds.push(outlet.id);
  const rule = await prisma.commerceRule.create({
    data: {
      name: `${name} fee`,
      slug: testId(`${label}-fee`).toLowerCase(),
      type: "DELIVERY_RULE",
      status: "ACTIVE",
      conditions: {},
      actions: { type: "SET_DELIVERY_FEE", value: fee },
      priority: 100,
      scopes: { create: [{ scopeType: "OUTLET", scopeId: outlet.id }] },
    },
  });
  ruleIds.push(rule.id);
  return outlet;
}

async function makeVariant(
  label: string,
  price: number,
  stock: Array<{ outletId: string; available: number; supplyPrice?: number }>,
  owner?: string
) {
  const slug = testId(label).toLowerCase();
  const product = await prisma.product.create({
    data: {
      name: slug,
      slug,
      status: "PUBLISHED",
      kind: owner ? "OUTLET" : "PLATFORM",
      ownerOutletId: owner ?? null,
      variants: { create: { name: "M", sku: slug.toUpperCase(), price } },
    },
    include: { variants: true },
  });
  productIds.push(product.id);
  const variantId = product.variants[0].id;
  for (const s of stock) {
    await prisma.inventory.create({
      data: { variantId, outletId: s.outletId, available: s.available, supplyPrice: s.supplyPrice },
    });
  }
  return variantId;
}

async function join(actor: Actor, outletId: string, roleSlug: string) {
  const role = await prisma.role.findUniqueOrThrow({ where: { slug: roleSlug } });
  await prisma.membership.create({ data: { userId: actor.userId, roleId: role.id, outletId } });
}

async function fillCart(lines: Array<[string, number]>) {
  const cart = await prisma.cart.upsert({
    where: { userId: customer.userId },
    create: { userId: customer.userId },
    update: {},
  });
  await prisma.cartItem.deleteMany({ where: { cartId: cart.id } });
  await prisma.cartItem.createMany({
    data: lines.map(([variantId, quantity]) => ({ cartId: cart.id, variantId, quantity })),
  });
}

/** Places the cart cash-on-delivery: confirmed at once, deliveries offered. */
async function placeCod(expectedTotal?: number) {
  const r = await callAction(
    "lib/actions/payments.ts",
    "initiatePayment",
    [{ addressId, paymentMethod: "COD", ...(expectedTotal !== undefined ? { expectedTotal } : {}) }],
    { cookie: customer.cookie, ip: IP }
  );
  const failed = (r.value as { error?: string } | null)?.error;
  if (failed && expectedTotal !== 1) throw new Error(`order not placed: ${failed}`);
  return r;
}

async function lastOrder() {
  return prisma.order.findFirstOrThrow({
    where: { userId: customer.userId },
    orderBy: { createdAt: "desc" },
    include: {
      deliveries: { orderBy: { createdAt: "asc" }, include: { items: true } },
      items: true,
      refunds: true,
      payments: true,
    },
  });
}

const stockAt = async (variantId: string, outletId: string) =>
  prisma.inventory.findUniqueOrThrow({
    where: { variantId_outletId: { variantId, outletId } },
    select: { available: true, reserved: true },
  });

async function runClock() {
  const res = await pnFetch("/api/cron/delivery-deadlines", {
    ip: IP,
    headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
  });
  expect(res.status).toBe(200);
  return res.json();
}

beforeAll(async () => {
  [ownerA, staffA, ownerB, customer, admin] = await Promise.all([
    makeActor("routeownera"),
    makeActor("routestaffa"),
    makeActor("routeownerb"),
    makeActor("routecustomer"),
    makeActor("routeadmin", "SUPER_ADMIN"),
  ]);
  // Cash on delivery needs the market to offer it (plan D5).
  const marketName = testId("route-market").toLowerCase();
  marketId = (
    await prisma.market.create({ data: { name: marketName, slug: marketName, pincodes: [PIN], codEnabled: true } })
  ).id;
  A = await makeOutlet("route-a", "OWN", [1, 2], 40);
  B = await makeOutlet("route-b", "PARTNER", [2, 3], 30);
  await join(ownerA, A.id, "OUTLET_OWNER");
  await join(staffA, A.id, "OUTLET_STAFF");
  await join(ownerB, B.id, "OUTLET_OWNER");

  v.p1 = await makeVariant("p1", 300, [
    { outletId: A.id, available: 10 },
    { outletId: B.id, available: 10, supplyPrice: 100 },
  ]);
  v.p2 = await makeVariant("p2", 200, [{ outletId: A.id, available: 10 }]);
  v.o3 = await makeVariant("o3", 1200, [{ outletId: B.id, available: 5 }], B.id);
  v.p5 = await makeVariant("p5", 300, [{ outletId: B.id, available: 5, supplyPrice: 295 }]);

  const address = await prisma.address.create({
    data: {
      userId: customer.userId,
      name: "Route Customer",
      phone: "9999999999",
      addressLine1: "2 Test Row",
      city: "Testpur",
      state: "Jharkhand",
      pincode: PIN,
      isDefault: true,
    },
  });
  addressId = address.id;

  // Compile the pages whose actions this tier calls.
  await renderCheck(`/outlet/${A.slug}/orders`, { cookie: ownerA.cookie, ip: IP });
  await renderCheck("/admin/deliveries", { cookie: admin.cookie, ip: IP });
  await renderCheck("/checkout", { cookie: customer.cookie, ip: IP });
}, 180_000);

afterAll(async () => {
  for (const a of [customer, ownerA, staffA, ownerB, admin]) if (a) await destroyActor(a);
  await prisma.commerceRule.deleteMany({ where: { id: { in: ruleIds } } });
  await prisma.product.deleteMany({ where: { id: { in: productIds } } });
  await prisma.outlet.deleteMany({ where: { id: { in: outletIds } } });
  if (marketId) await prisma.market.delete({ where: { id: marketId } });
}, 60_000);

const line = (variantId: string, kind: "PLATFORM" | "OUTLET", unitPrice: number, quantity = 1) => ({
  variantId,
  quantity,
  isBundle: false,
  unitPrice: unitPrice * 100,
  productName: variantId,
  product: { kind, ownerOutletId: kind === "OUTLET" ? B.id : null, deliveryRestriction: "NONE" },
});

describe("route()", () => {
  test("a platform line rides with the outlet already sending an outlet product (scenario 6)", async () => {
    const plan = await route([line(v.p1, "PLATFORM", 300), line(v.o3, "OUTLET", 1200)], await resolveCoverage(PIN));
    expect(plan.unavailable).toEqual([]);
    expect(plan.groups.map((g) => [g.outlet.id, g.variantIds.sort()])).toEqual([[B.id, [v.p1, v.o3].sort()]]);
  });

  test("lines no single outlet can send split into deliveries (scenario 7)", async () => {
    const plan = await route([line(v.p2, "PLATFORM", 200), line(v.o3, "OUTLET", 1200)], await resolveCoverage(PIN));
    const byOutlet = Object.fromEntries(plan.groups.map((g) => [g.outlet.id, g.variantIds]));
    expect(byOutlet).toEqual({ [B.id]: [v.o3], [A.id]: [v.p2] });
    expect(plan.groups.every((g) => g.mode === "LOCAL")).toBe(true);
  });

  test("an excluded outlet is skipped", async () => {
    const plan = await route([line(v.p1, "PLATFORM", 300)], await resolveCoverage(PIN), [B.id, A.id]);
    expect(plan.groups).toEqual([]);
    expect(plan.unavailable[0]?.variantId).toBe(v.p1);
  });

  test("a partner listing with no margin left is not routed to", async () => {
    const plan = await route([line(v.p5, "PLATFORM", 300)], await resolveCoverage(PIN));
    expect(plan.groups).toEqual([]);
    expect(plan.unavailable[0]?.reason).toBe("Out of stock near you");
  });

  test("more than anyone holds is unavailable", async () => {
    const plan = await route([line(v.p2, "PLATFORM", 200, 11)], await resolveCoverage(PIN));
    expect(plan.unavailable.map((u) => u.variantId)).toEqual([v.p2]);
  });
});

describe("placing an order", () => {
  test("the cart shows the deliveries it will arrive in", async () => {
    await fillCart([
      [v.p2, 1],
      [v.o3, 1],
    ]);
    const r = await renderCheck("/cart", { cookie: customer.cookie, ip: IP });
    expect(r.kind, explain(r)).toBe("ok");
    const text = r.kind === "ok" ? r.visible : "";
    expect(text).toContain("Delivery 1 of 2");
    expect(text).toContain(`Sold by ${testId("route-b")}`.slice(0, 20));
  }, 60_000);

  test("a total that moved is refused before anything is placed (E2)", async () => {
    await fillCart([[v.p2, 1]]);
    const before = await prisma.order.count({ where: { userId: customer.userId } });
    const r = await placeCod(1);
    expect(r.error, r.raw.slice(0, 300)).toBeNull();
    expect((r.value as { priceChanged?: boolean }).priceChanged).toBe(true);
    expect(await prisma.order.count({ where: { userId: customer.userId } })).toBe(before);
  }, 60_000);

  test("two outlets → two deliveries, each with its own fee and stock (scenario 7)", async () => {
    await fillCart([
      [v.p2, 1],
      [v.o3, 1],
    ]);
    const r = await placeCod(1470);
    expect(r.error, r.raw.slice(0, 300)).toBeNull();

    const order = await lastOrder();
    expect(Number(order.total)).toBe(1470);
    expect(Number(order.deliveryFee)).toBe(70);
    const byOutlet = Object.fromEntries(order.deliveries.map((d) => [d.outletId!, d] as const));
    expect(Number(byOutlet[A.id].fee)).toBe(40);
    expect(Number(byOutlet[B.id].fee)).toBe(30);
    expect(order.deliveries.every((d) => d.status === "OFFERED" && d.offerExpiresAt)).toBe(true);
    expect(byOutlet[A.id].items.map((i) => i.variantId)).toEqual([v.p2]);
    expect(byOutlet[B.id].items.map((i) => [i.variantId, i.kind])).toEqual([[v.o3, "OUTLET"]]);
    // Paid (cash on delivery confirmed): the stock is taken, not just held.
    expect(await stockAt(v.p2, A.id)).toEqual({ available: 9, reserved: 0 });
    expect(await stockAt(v.o3, B.id)).toEqual({ available: 4, reserved: 0 });
  }, 60_000);
});

describe("outlets answering", () => {
  test("an outlet can't accept another outlet's delivery, by slug or by id", async () => {
    const order = await lastOrder();
    const ofB = order.deliveries.find((d) => d.outletId === B.id)!;
    const viaOwnSlug = await callAction(ORDERS, "acceptOutletDelivery", [A.slug, ofB.id], { cookie: ownerA.cookie, ip: IP });
    expect(viaOwnSlug.error?.message).toContain("no longer waiting");
    const viaTheirSlug = await callAction(ORDERS, "acceptOutletDelivery", [B.slug, ofB.id], { cookie: ownerA.cookie, ip: IP });
    expect(isUnauthorized(viaTheirSlug)).toBe(true);
    expect((await prisma.delivery.findUniqueOrThrow({ where: { id: ofB.id } })).status).toBe("OFFERED");
  }, 60_000);

  test("staff can't accept; the owner can, and then moves it along", async () => {
    const order = await lastOrder();
    const ofA = order.deliveries.find((d) => d.outletId === A.id)!;
    const staff = await callAction(ORDERS, "acceptOutletDelivery", [A.slug, ofA.id], { cookie: staffA.cookie, ip: IP });
    expect(isUnauthorized(staff)).toBe(true);

    const owner = await callAction(ORDERS, "acceptOutletDelivery", [A.slug, ofA.id], { cookie: ownerA.cookie, ip: IP });
    expect(owner.error, owner.raw.slice(0, 300)).toBeNull();
    const again = await callAction(ORDERS, "acceptOutletDelivery", [A.slug, ofA.id], { cookie: ownerA.cookie, ip: IP });
    expect(again.error?.message).toContain("no longer waiting");

    const skip = await callAction(ORDERS, "advanceOutletDelivery", [A.slug, { deliveryId: ofA.id, to: "DELIVERED" }], {
      cookie: staffA.cookie,
      ip: IP,
    });
    expect(skip.error?.message).toContain("isn't next");
    const prep = await callAction(ORDERS, "advanceOutletDelivery", [A.slug, { deliveryId: ofA.id, to: "PREPARING" }], {
      cookie: staffA.cookie,
      ip: IP,
    });
    expect(prep.error, prep.raw.slice(0, 300)).toBeNull();
    expect((await prisma.delivery.findUniqueOrThrow({ where: { id: ofA.id } })).status).toBe("PREPARING");
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("PROCESSING");
  }, 60_000);

  test("rejecting drops and refunds the outlet's own line, and re-routes the platform line (scenario 8)", async () => {
    await fillCart([
      [v.p1, 1],
      [v.o3, 1],
    ]);
    const placed = await placeCod(1530);
    expect(placed.error, placed.raw.slice(0, 300)).toBeNull();
    const order = await lastOrder();
    expect(order.deliveries).toHaveLength(1);
    const atB = order.deliveries[0];
    expect(atB.outletId).toBe(B.id);
    const p1AtA = await stockAt(v.p1, A.id);
    const p1AtB = await stockAt(v.p1, B.id);

    const r = await callAction(ORDERS, "rejectOutletDelivery", [B.slug, { deliveryId: atB.id, reason: "Out of stock" }], {
      cookie: ownerB.cookie,
      ip: IP,
    });
    expect(r.error, r.raw.slice(0, 300)).toBeNull();

    const after = await lastOrder();
    const rejected = after.deliveries.find((d) => d.id === atB.id)!;
    expect(rejected.status).toBe("REJECTED");
    expect(rejected.closeReason).toBe("Out of stock");
    const moved = after.deliveries.find((d) => d.id !== atB.id)!;
    expect(moved.outletId).toBe(A.id);
    expect(moved.status).toBe("OFFERED");
    expect(Number(moved.fee)).toBe(30); // the bill doesn't change
    const itemOf = (variantId: string) => after.items.find((i: { variantId: string }) => i.variantId === variantId)!;
    expect(itemOf(v.p1).deliveryId).toBe(moved.id);
    expect(itemOf(v.o3).cancelledAt).not.toBeNull();

    // Cash on delivery: nothing to send back, the rider collects less.
    expect(after.refunds.map((x) => [Number(x.amount), x.status])).toEqual([[1200, "NONE_DUE"]]);
    expect(Number(after.payments[0].amount)).toBe(330);

    expect(await stockAt(v.p1, B.id)).toEqual({ available: p1AtB.available + 1, reserved: 0 });
    expect(await stockAt(v.p1, A.id)).toEqual({ available: p1AtA.available - 1, reserved: 0 });
  }, 90_000);
});

describe("the clock and the operators", () => {
  let holdId = "";

  test("an unanswered offer lapses; with nobody else to take it, it waits on hold", async () => {
    await fillCart([[v.p2, 2]]);
    const placed = await placeCod(440);
    expect(placed.error, placed.raw.slice(0, 300)).toBeNull();
    const order = await lastOrder();
    await prisma.delivery.updateMany({
      where: { orderId: order.id },
      data: { offerExpiresAt: new Date(Date.now() - 60_000) },
    });

    await runClock();
    const after = await lastOrder();
    expect(after.deliveries[0].status).toBe("REJECTED");
    expect(after.deliveries[0].closeReason).toBe("No answer in time");
    const hold = after.deliveries[1];
    expect(hold.status).toBe("ON_HOLD");
    expect(hold.outletId).toBeNull();
    expect(hold.holdExpiresAt).not.toBeNull();
    holdId = hold.id;
  }, 90_000);

  test("an operator gives it to an outlet that reaches the address", async () => {
    await prisma.inventory.create({ data: { variantId: v.p2, outletId: B.id, available: 3, supplyPrice: 50 } });
    const r = await callAction(
      "lib/actions/deliveries.ts",
      "reassignDelivery",
      [{ deliveryId: holdId, outletId: B.id, reason: "Called Bloom, they have it" }],
      { cookie: admin.cookie, ip: IP }
    );
    expect(r.error, r.raw.slice(0, 300)).toBeNull();
    const d = await prisma.delivery.findUniqueOrThrow({ where: { id: holdId } });
    expect([d.status, d.outletId]).toEqual(["OFFERED", B.id]);
    expect(await stockAt(v.p2, B.id)).toEqual({ available: 1, reserved: 0 });
  }, 60_000);

  test("a customer can't reassign or cancel deliveries", async () => {
    for (const [name, arg] of [
      ["reassignDelivery", { deliveryId: holdId, outletId: A.id, reason: "x" }],
      ["cancelDeliveryAndRefund", { deliveryId: holdId, reason: "x" }],
    ] as const) {
      const r = await callAction("lib/actions/deliveries.ts", name, [arg], { cookie: customer.cookie, ip: IP });
      expect(isUnauthorized(r), name).toBe(true);
    }
    expect((await prisma.delivery.findUniqueOrThrow({ where: { id: holdId } })).status).toBe("OFFERED");
  }, 60_000);

  test("cancelling gives the stock back and closes the order", async () => {
    const r = await callAction(
      "lib/actions/deliveries.ts",
      "cancelDeliveryAndRefund",
      [{ deliveryId: holdId, reason: "Customer asked to cancel" }],
      { cookie: admin.cookie, ip: IP }
    );
    expect(r.error, r.raw.slice(0, 300)).toBeNull();
    const order = await lastOrder();
    expect(order.status).toBe("CANCELLED");
    expect(order.refunds.map((x) => [Number(x.amount), x.status])).toEqual([[440, "NONE_DUE"]]);
    expect(await stockAt(v.p2, B.id)).toEqual({ available: 3, reserved: 0 });
  }, 60_000);
});

describe("payment callback twice", () => {
  test("a replayed capture offers each delivery once", async () => {
    const order = await prisma.order.create({
      data: {
        orderNumber: testId("ord").toUpperCase(),
        userId: customer.userId,
        addressId,
        subtotal: 1200,
        total: 1230,
        deliveryFee: 30,
        status: "PENDING",
        inventoryStatus: "RESERVED",
        deliveries: { create: { outletId: B.id, mode: "LOCAL", fee: 30, etaDaysMin: 2, etaDaysMax: 3 } },
      },
      include: { deliveries: true },
    });
    const gatewayOrderId = testId("pn_cf");
    await prisma.payment.create({ data: { orderId: order.id, gatewayOrderId, amount: 1230, status: "PENDING" } });

    const body = JSON.stringify({
      type: "PAYMENT_SUCCESS_WEBHOOK",
      data: {
        order: { order_id: gatewayOrderId, order_amount: 1230 },
        payment: { cf_payment_id: testId("cf_pay"), payment_status: "SUCCESS", payment_amount: 1230, payment_group: "upi" },
      },
    });
    const timestamp = String(Date.now());
    const signature = crypto.createHmac("sha256", process.env.CASHFREE_SECRET_KEY!).update(timestamp + body).digest("base64");
    for (let i = 0; i < 2; i++) {
      const res = await pnPostJson("/api/cashfree/webhook", body, {
        ip: IP,
        headers: { "x-webhook-signature": signature, "x-webhook-timestamp": timestamp },
      });
      expect(res.status).toBe(200);
    }

    const d = await prisma.delivery.findUniqueOrThrow({ where: { id: order.deliveries[0].id } });
    expect(d.status).toBe("OFFERED");
    const told = await prisma.notification.count({
      where: { userId: ownerB.userId, title: `New order ${order.orderNumber}` },
    });
    expect(told).toBe(1);
  }, 60_000);
});

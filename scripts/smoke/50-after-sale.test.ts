/**
 * Phase 6: after-sale and quality (docs/MARKETPLACE_PLAN.md §8.5, §9.1, §10;
 * PRD §17.3 "cancel after payment" and "partial fulfilment").
 *
 * A private world at a pincode nobody else serves: own outlet A (platform
 * plant) and partner P (its own bonsai), each with an owner and a rider, and
 * a customer. Orders are placed cash-on-delivery over HTTP; one is turned
 * into a paid online order by hand, since tests can't pay Cashfree.
 *
 * Everything is created under the pntest_ namespace and removed in afterAll.
 */

import { test, expect, beforeAll, afterAll, describe, mock } from "bun:test";
import { prisma } from "@/lib/prisma";
import { addBusinessHours } from "@/lib/datetime";
import { checkQuality, scoreFrom } from "@/lib/quality";
import { resolveCoverage } from "@/lib/coverage";
import { codDuePaise } from "@/lib/deliveries";
import { callAction } from "../harness/action";
import { renderCheck, explain } from "../harness/render";

// checkQuality runs in-process here; a suspension re-routes the outlet's
// offers, which revalidates pages, and there is no Next request to do it in.
mock.module("next/cache", () => ({
  revalidatePath: () => {},
  revalidateTag: () => {},
  updateTag: () => {},
  unstable_cache: <T,>(fn: T) => fn,
}));
import { fileIp } from "../harness/net";
import { makeActor, destroyActor, makeDelivery, type Actor } from "../harness/session";
import { testId } from "../harness/env";

const IP = fileIp(import.meta.url);
const PIN = "799994";
const ORDERS = "lib/actions/outlet-orders.ts";
const RIDER = "lib/actions/rider.ts";
const RETURNS = "lib/actions/returns.ts";
const CUSTOMER_ORDERS = "lib/actions/orders.ts";

let admin: Actor, ownerA: Actor, riderA: Actor, ownerP: Actor, riderP: Actor, customer: Actor;
let A = { id: "", slug: "" };
let P = { id: "", slug: "" };
let marketId = "";
const ruleIds: string[] = [];
const productIds: string[] = [];
let plant = "";
let bonsai = "";
let addressId = "";

const as = (actor: Actor) => ({ cookie: actor.cookie, ip: IP });
/** Customer actions are posted to the customer's own page, which bundles them. */
const onOrder = (actor: Actor, orderId: string, path = "") => ({ ...as(actor), postTo: `/account/orders/${orderId}${path}` });
const ok = (r: { error: unknown; raw: string }) => expect(r.error, r.raw.slice(0, 300)).toBeNull();

async function outlet(label: string, type: "OWN" | "PARTNER", fee: number) {
  const name = testId(label);
  const o = await prisma.outlet.create({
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
      serviceAreas: { create: { name: "Area", mode: "PINCODES", pincodes: [PIN], etaDaysMin: 1, etaDaysMax: 2 } },
    },
    select: { id: true, slug: true },
  });
  ruleIds.push(
    (
      await prisma.commerceRule.create({
        data: {
          name: `${name} fee`,
          slug: testId(`${label}-fee`).toLowerCase(),
          type: "DELIVERY_RULE",
          status: "ACTIVE",
          conditions: {},
          actions: { type: "SET_DELIVERY_FEE", value: fee },
          priority: 100,
          scopes: { create: [{ scopeType: "OUTLET", scopeId: o.id }] },
        },
      })
    ).id
  );
  return o;
}

async function join(actor: Actor, outletId: string, role: string) {
  const r = await prisma.role.findUniqueOrThrow({ where: { slug: role } });
  await prisma.membership.create({ data: { userId: actor.userId, roleId: r.id, outletId } });
}

async function product(label: string, price: number, owner: string | null, outletId: string) {
  const slug = testId(label).toLowerCase();
  const plantType = await prisma.productType.findUniqueOrThrow({ where: { slug: "plant" } });
  const p = await prisma.product.create({
    data: {
      name: slug,
      slug,
      status: "PUBLISHED",
      kind: owner ? "OUTLET" : "PLATFORM",
      ownerOutletId: owner,
      productTypeId: plantType.id,
      variants: { create: { name: "M", sku: slug.toUpperCase(), price } },
    },
    include: { variants: true },
  });
  productIds.push(p.id);
  await prisma.inventory.create({ data: { variantId: p.variants[0].id, outletId, available: 30 } });
  return p.variants[0].id;
}

/** Places the cart cash-on-delivery and returns the order with its deliveries. */
async function place(lines: Array<[string, number]>) {
  const cart = await prisma.cart.upsert({ where: { userId: customer.userId }, create: { userId: customer.userId }, update: {} });
  await prisma.cartItem.deleteMany({ where: { cartId: cart.id } });
  await prisma.cartItem.createMany({ data: lines.map(([variantId, quantity]) => ({ cartId: cart.id, variantId, quantity })) });
  const r = await callAction("lib/actions/payments.ts", "initiatePayment", [{ addressId, paymentMethod: "COD" }], as(customer));
  ok(r);
  expect((r.value as { error?: string }).error).toBeUndefined();
  return prisma.order.findFirstOrThrow({
    where: { userId: customer.userId },
    orderBy: { createdAt: "desc" },
    include: { deliveries: true, items: true },
  });
}

const deliveryAt = (order: { deliveries: Array<{ id: string; outletId: string | null; status: string }> }, outletId: string) =>
  order.deliveries.find((d) => d.outletId === outletId && d.status !== "REJECTED")!.id;

/** Accept, pack and hand to the rider: READY with the rider on it. */
async function ready(o: { slug: string }, owner: Actor, rider: Actor, deliveryId: string) {
  ok(await callAction(ORDERS, "acceptOutletDelivery", [o.slug, deliveryId], as(owner)));
  ok(await callAction(ORDERS, "advanceOutletDelivery", [o.slug, { deliveryId, to: "PREPARING" }], as(owner)));
  ok(await callAction(ORDERS, "advanceOutletDelivery", [o.slug, { deliveryId, to: "READY" }], as(owner)));
  ok(await callAction(ORDERS, "assignOutletRider", [o.slug, { deliveryId, riderId: rider.userId }], as(owner)));
}

async function deliver(rider: Actor, deliveryId: string) {
  ok(await callAction(RIDER, "startRiderDelivery", [deliveryId], as(rider)));
  const d = await prisma.delivery.findUniqueOrThrow({ where: { id: deliveryId } });
  const due = await codDuePaise(deliveryId);
  ok(await callAction(RIDER, "completeRiderDelivery", [deliveryId, { otp: d.otp!, ...(due > 0 ? { cod: "CASH" } : {}) }], as(rider)));
}

beforeAll(async () => {
  [admin, ownerA, riderA, ownerP, riderP, customer] = await Promise.all([
    makeActor("asadmin", "SUPER_ADMIN"),
    makeActor("asownera"),
    makeActor("asridera"),
    makeActor("asownerp"),
    makeActor("asriderp"),
    makeActor("ascustomer"),
  ]);
  const marketName = testId("as-market").toLowerCase();
  marketId = (await prisma.market.create({ data: { name: marketName, slug: marketName, pincodes: [PIN], codEnabled: true } })).id;

  A = await outlet("as-a", "OWN", 40);
  P = await outlet("as-p", "PARTNER", 30);
  await join(ownerA, A.id, "OUTLET_OWNER");
  await join(riderA, A.id, "RIDER");
  await join(ownerP, P.id, "OUTLET_OWNER");
  await join(riderP, P.id, "RIDER");

  plant = await product("as-plant", 300, null, A.id);
  bonsai = await product("as-bonsai", 1200, P.id, P.id);

  addressId = (
    await prisma.address.create({
      data: {
        userId: customer.userId,
        name: "After-sale Customer",
        phone: "9999999996",
        addressLine1: "2 Test Row",
        city: "Testpur",
        state: "Jharkhand",
        pincode: PIN,
        isDefault: true,
      },
    })
  ).id;

  await renderCheck(`/outlet/${A.slug}/orders`, as(ownerA));
  await renderCheck("/rider", as(riderA));
  await renderCheck("/checkout", as(customer));
  await renderCheck("/admin/returns", as(admin));
}, 180_000);

afterAll(async () => {
  for (const a of [customer, ownerA, riderA, ownerP, riderP, admin]) if (a) await destroyActor(a);
  await prisma.outletLedgerEntry.deleteMany({ where: { outletId: { in: [A.id, P.id] } } });
  await prisma.commerceRule.deleteMany({ where: { id: { in: ruleIds } } });
  await prisma.product.deleteMany({ where: { id: { in: productIds } } });
  await prisma.outlet.deleteMany({ where: { id: { in: [A.id, P.id] } } });
  if (marketId) await prisma.market.delete({ where: { id: marketId } });
}, 60_000);

describe("deadlines and scores", () => {
  test("offer deadlines count opening hours only (9 to 7, IST)", () => {
    const ist = (s: string) => new Date(`${s}+05:30`);
    expect(addBusinessHours(ist("2026-10-21T18:00:00"), 2, 9, 19)).toEqual(ist("2026-10-22T10:00:00"));
    expect(addBusinessHours(ist("2026-10-21T10:00:00"), 2, 9, 19)).toEqual(ist("2026-10-21T12:00:00"));
    expect(addBusinessHours(ist("2026-10-21T03:00:00"), 2, 9, 19)).toEqual(ist("2026-10-21T11:00:00"));
  });

  test("a quality score needs enough deliveries to mean anything", () => {
    expect(scoreFrom(9, 1)).toBeNull();
    expect(scoreFrom(20, 1)).toBeCloseTo(0.95);
  });
});

describe("cancel after payment", () => {
  test("a paid order cancelled before packing is refunded in full and its stock comes back", async () => {
    const order = await place([[plant, 2]]);
    // As if paid online: tests can't take a real Cashfree payment.
    await prisma.payment.updateMany({
      where: { orderId: order.id },
      data: { method: "upi", status: "CAPTURED", gatewayOrderId: `pn_${testId("x").replace(/[^a-zA-Z0-9]/g, "")}` },
    });
    const before = await prisma.inventory.findFirstOrThrow({ where: { variantId: plant, outletId: A.id } });

    ok(await callAction(CUSTOMER_ORDERS, "cancelOrder", [order.id, "Changed my mind"], onOrder(customer, order.id)));

    const after = await prisma.order.findUniqueOrThrow({ where: { id: order.id }, include: { deliveries: true, refunds: true } });
    expect(after.status).toBe("CANCELLED");
    expect(after.deliveries.every((d) => d.status === "CANCELLED")).toBe(true);
    // The whole bill back (the gateway refuses a made-up payment, so the row waits for an operator).
    expect(after.refunds.reduce((s, r) => s + Number(r.amount), 0)).toBe(Number(order.total));
    expect(after.refunds.every((r) => ["PROCESSED", "FAILED"].includes(r.status))).toBe(true);
    const stock = await prisma.inventory.findFirstOrThrow({ where: { variantId: plant, outletId: A.id } });
    expect(stock.available).toBe(before.available + 2);
  }, 90_000);

  test("the admin's status menu can't pretend to refund, or cancel what has left", async () => {
    const order = await place([[plant, 1]]);
    const set = (status: string) => callAction(CUSTOMER_ORDERS, "updateOrderStatus", [order.id, status], { ...as(admin), postTo: `/admin/orders/${order.id}` });
    expect((await set("REFUNDED")).error?.message ?? "").toContain("Cancel and refund");
    expect((await set("PENDING")).error?.message ?? "").toContain("back to unpaid");
    const id = deliveryAt(order, A.id);
    await prisma.delivery.update({ where: { id }, data: { status: "OUT_FOR_DELIVERY" } });
    expect((await set("CANCELLED")).error?.message ?? "").toContain("already left");
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe(order.status);
    await prisma.delivery.update({ where: { id }, data: { status: "OFFERED" } });
    ok(await set("CANCELLED"));
    expect((await prisma.delivery.findUniqueOrThrow({ where: { id } })).status).toBe("CANCELLED");
    expect((await set("DELIVERED")).error?.message ?? "").toContain("closed");
  }, 90_000);

  test("once one outlet is packing, the order can't be cancelled whole; the other delivery still can", async () => {
    const order = await place([
      [plant, 1],
      [bonsai, 1],
    ]);
    expect(order.deliveries).toHaveLength(2);
    const atA = deliveryAt(order, A.id);
    const atP = deliveryAt(order, P.id);
    ok(await callAction(ORDERS, "acceptOutletDelivery", [A.slug, atA], as(ownerA)));
    ok(await callAction(ORDERS, "advanceOutletDelivery", [A.slug, { deliveryId: atA, to: "PREPARING" }], as(ownerA)));

    const whole = await callAction(CUSTOMER_ORDERS, "cancelOrder", [order.id, "Changed my mind"], onOrder(customer, order.id));
    expect(whole.error?.message).toContain("already being packed");
    const packing = await callAction(CUSTOMER_ORDERS, "cancelMyDelivery", [order.id, atA, "Changed my mind"], onOrder(customer, order.id));
    expect(packing.error?.message).toContain("started packing");

    ok(await callAction(CUSTOMER_ORDERS, "cancelMyDelivery", [order.id, atP, "Changed my mind"], onOrder(customer, order.id)));
    expect((await prisma.delivery.findUniqueOrThrow({ where: { id: atP } })).status).toBe("CANCELLED");
    expect((await prisma.delivery.findUniqueOrThrow({ where: { id: atA } })).status).toBe("PREPARING");

    // Someone else's order is not theirs to cancel.
    const other = await callAction(CUSTOMER_ORDERS, "cancelMyDelivery", [order.id, atA, "x"], onOrder(ownerP, order.id));
    expect(other.error?.message).toContain("Order not found");
  }, 90_000);
});

describe("partial fulfilment", () => {
  let orderId = "";
  let atA = "";

  test("the partner turns its part down: its product is refunded, the rest still comes, and only that is collected", async () => {
    const order = await place([
      [plant, 1],
      [bonsai, 1],
    ]);
    orderId = order.id;
    atA = deliveryAt(order, A.id);
    const atP = deliveryAt(order, P.id);
    const bonsaiLine = order.items.find((i) => i.variantId === bonsai)!;

    ok(await callAction(ORDERS, "rejectOutletDelivery", [P.slug, { deliveryId: atP, reason: "Out of stock" }], as(ownerP)));
    const line = await prisma.orderItem.findUniqueOrThrow({ where: { id: bonsaiLine.id } });
    expect(line.cancelledAt).not.toBeNull();

    const cod = await prisma.payment.findFirstOrThrow({ where: { orderId, method: "COD" } });
    expect(Number(cod.amount)).toBeLessThan(Number(order.total));

    await ready(A, ownerA, riderA, atA);
    await deliver(riderA, atA);
    const after = await prisma.order.findUniqueOrThrow({ where: { id: orderId }, include: { deliveries: { include: { cashCollection: true } } } });
    expect(after.status).toBe("DELIVERED");
    const cash = after.deliveries.find((d) => d.id === atA)!.cashCollection!;
    expect(Number(cash.amount)).toBe(Number(cod.amount));
  }, 120_000);

  test("the delivery leaving sends an SMS (logged; dry run without a provider)", async () => {
    const logs = await prisma.messageLog.findMany({ where: { to: "…9996", createdAt: { gt: new Date(Date.now() - 5 * 60_000) } } });
    expect(logs.map((l) => l.template)).toEqual(expect.arrayContaining(["DISPATCHED", "DELIVERED"]));
  });

  describe("a complaint on what came", () => {
    let complaintId = "";

    test("needs photos from our upload, and items from that delivery", async () => {
      const plantLine = (await prisma.orderItem.findFirstOrThrow({ where: { orderId, variantId: plant } })).id;
      const base = { orderId, deliveryId: atA, itemIds: [plantLine], type: "REFUND", reason: "Damaged" };
      const noPhoto = await callAction(RETURNS, "createReturnRequest", [{ ...base, images: [] }], onOrder(customer, orderId, "/return"));
      expect((noPhoto.value as { error?: string }).error).toContain("photo");
      const foreignPhoto = await callAction(RETURNS, "createReturnRequest", [{ ...base, images: ["https://x.example/a.jpg"] }], onOrder(customer, orderId, "/return"));
      expect((foreignPhoto.value as { success: boolean }).success).toBe(false);

      // A plant's window is 48 hours.
      await prisma.delivery.update({ where: { id: atA }, data: { deliveredAt: new Date(Date.now() - 49 * 60 * 60 * 1000) } });
      const late = await callAction(RETURNS, "createReturnRequest", [{ ...base, images: ["returns/pntest.jpg"] }], onOrder(customer, orderId, "/return"));
      expect((late.value as { error?: string }).error).toContain("window");
      await prisma.delivery.update({ where: { id: atA }, data: { deliveredAt: new Date() } });

      const r = await callAction(RETURNS, "createReturnRequest", [{ ...base, images: ["returns/pntest.jpg"] }], onOrder(customer, orderId, "/return"));
      ok(r);
      expect((r.value as { success: boolean }).success).toBe(true);
      complaintId = (r.value as { returnRequest: { id: string } }).returnRequest.id;

      const again = await callAction(RETURNS, "createReturnRequest", [{ ...base, images: ["returns/pntest.jpg"] }], onOrder(customer, orderId, "/return"));
      expect((again.value as { error?: string }).error).toContain("already a report open");
    }, 60_000);

    test("the outlet sees it on its orders page", async () => {
      const r = await renderCheck(`/outlet/${A.slug}/orders`, as(ownerA));
      expect(r.kind, explain(r)).toBe("ok");
      expect(r.html).toContain("Complaints");
    }, 30_000);

    test("support refunds part of it; cash paid at the door is flagged to pay back by hand", async () => {
      const refused = await callAction(RETURNS, "resolveComplaint", [{ id: complaintId, resolution: "PARTIAL", amount: 50, outletAtFault: true, notes: "x" }], as(customer));
      expect(refused.error).not.toBeNull();

      const tooMuch = await callAction(RETURNS, "resolveComplaint", [{ id: complaintId, resolution: "PARTIAL", amount: 100_000, outletAtFault: true, notes: "Sorry" }], as(admin));
      expect(tooMuch.error?.message).toContain("partial refund");

      ok(await callAction(RETURNS, "resolveComplaint", [{ id: complaintId, resolution: "PARTIAL", amount: 50, outletAtFault: true, notes: "Sorry about the leaf" }], as(admin)));
      const c = await prisma.returnRequest.findUniqueOrThrow({ where: { id: complaintId } });
      expect(c.status).toBe("COMPLETED");
      expect(Number(c.refundAmount)).toBe(50);
      const refund = await prisma.refund.findFirstOrThrow({ where: { orderId, reason: "Complaint: Damaged" } });
      expect(refund.status).toBe("FAILED");
      expect(refund.error).toContain("cash");

      const twice = await callAction(RETURNS, "resolveComplaint", [{ id: complaintId, resolution: "REFUND", outletAtFault: false, notes: "x" }], as(admin));
      expect(twice.error?.message).toContain("already been decided");

      // The same plant can't be compensated a second time.
      const plantLine = (await prisma.orderItem.findFirstOrThrow({ where: { orderId, variantId: plant } })).id;
      const repeat = await callAction(
        RETURNS,
        "createReturnRequest",
        [{ orderId, deliveryId: atA, itemIds: [plantLine], type: "REFUND", reason: "Damaged", images: ["returns/pntest.jpg"] }],
        onOrder(customer, orderId, "/return")
      );
      expect((repeat.value as { error?: string }).error).toContain("already sorted");
    }, 60_000);
  });
});

describe("a partner at fault", () => {
  test("a replacement goes out free, the partner is charged back, and too many strikes suspend it", async () => {
    const order = await place([[bonsai, 1]]);
    const atP = deliveryAt(order, P.id);
    await ready(P, ownerP, riderP, atP);
    await deliver(riderP, atP);
    const line = order.items.find((i) => i.variantId === bonsai)!;

    const r = await callAction(
      RETURNS,
      "createReturnRequest",
      [{ orderId: order.id, deliveryId: atP, itemIds: [line.id], type: "REPLACEMENT", reason: "Dead or wilting on arrival", images: ["returns/pntest.jpg"] }],
      onOrder(customer, order.id, "/return")
    );
    ok(r);
    const id = (r.value as { returnRequest: { id: string } }).returnRequest.id;
    ok(await callAction(RETURNS, "resolveComplaint", [{ id, resolution: "REPLACE", outletAtFault: true, notes: "A fresh one is coming" }], as(admin)));

    const c = await prisma.returnRequest.findUniqueOrThrow({ where: { id } });
    expect(c.status).toBe("APPROVED");
    const replacement = await prisma.delivery.findUniqueOrThrow({ where: { id: c.replacementDeliveryId! }, include: { items: true } });
    expect(replacement.status).toBe("OFFERED");
    expect(replacement.outletId).toBe(P.id);
    expect(replacement.items.map((i) => [Number(i.price), i.replacesItemId])).toEqual([[0, line.id]]);

    const recovery = await prisma.outletLedgerEntry.findFirstOrThrow({ where: { outletId: P.id, kind: "RECOVERY" } });
    expect(recovery.amount).toBe(-120_000);
    expect(Number(c.recoveredAmount)).toBe(1200);

    // Ten delivered (one real, nine filler) with two upheld: 80%, under the line.
    for (let n = 0; n < 9; n++) {
      const id = await makeDelivery(order.id, P.id);
      await prisma.delivery.update({ where: { id }, data: { status: "DELIVERED", deliveredAt: new Date() } });
    }
    await prisma.returnRequest.create({
      data: {
        orderId: order.id,
        deliveryId: atP,
        type: "REFUND",
        reason: "Damaged",
        status: "COMPLETED",
        resolution: "REFUND",
        outletAtFault: true,
        resolvedAt: new Date(),
      },
    });
    expect(await checkQuality(P.id)).toBe("suspended");
    expect((await prisma.outlet.findUniqueOrThrow({ where: { id: P.id } })).status).toBe("SUSPENDED");
    expect((await resolveCoverage(PIN)).local.map((o) => o.id)).not.toContain(P.id);
  }, 180_000);

  test("complaints render for support", async () => {
    const r = await renderCheck("/admin/returns", as(admin));
    expect(r.kind, explain(r)).toBe("ok");
  }, 30_000);
});

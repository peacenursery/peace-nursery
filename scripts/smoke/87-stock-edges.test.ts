/**
 * Stock and team edges (lib/actions/outlet.ts, lib/actions/counter-sales.ts):
 * a shelf count is physical, so units paid for but not yet out the door
 * (captured: in neither `available` nor `reserved`) never go back on sale;
 * and a rider with a delivery on the road or cash not handed in can't be
 * removed, while deliveries they hadn't taken out are unassigned. Runs
 * against the dev server.
 */

import { test, expect, beforeAll, afterAll, describe } from "bun:test";
import { prisma } from "@/lib/prisma";
import { callAction } from "../harness/action";
import { fileIp } from "../harness/net";
import { makeActor, destroyActor, type Actor } from "../harness/session";
import { testId } from "../harness/env";

const IP = fileIp(import.meta.url);
const OUTLET = "lib/actions/outlet.ts";

let owner: Actor;
let rider: Actor;
let customer: Actor;
let A = { id: "", slug: "" };
let variantId = "";
let sku = "";
let readyId = "";

const as = (actor: Actor) => ({ cookie: actor.cookie, ip: IP });
const line = () => prisma.inventory.findUniqueOrThrow({ where: { variantId_outletId: { variantId, outletId: A.id } } });

async function delivery(status: string, extra: { riderId?: string; quantity?: number; captured?: boolean } = {}) {
  const order = await prisma.order.create({
    data: {
      orderNumber: testId("se").toUpperCase(),
      userId: customer.userId,
      status: "CONFIRMED",
      inventoryStatus: extra.captured === false ? "RESERVED" : "CAPTURED",
      subtotal: 500,
      total: 500,
      deliveries: { create: { outletId: A.id, mode: "LOCAL", status, etaDaysMin: 0, etaDaysMax: 1, riderId: extra.riderId ?? null } },
    },
    include: { deliveries: true },
  });
  const d = order.deliveries[0];
  if (extra.quantity) {
    await prisma.orderStockMovement.create({
      data: { orderId: order.id, deliveryId: d.id, variantId, outletId: A.id, quantity: extra.quantity },
    });
  }
  return d.id;
}

beforeAll(async () => {
  [owner, rider, customer] = await Promise.all([makeActor("seowner"), makeActor("serider"), makeActor("secust")]);
  const name = testId("se-a");
  A = await prisma.outlet.create({
    data: {
      name,
      slug: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      type: "PARTNER",
      status: "ACTIVE",
      addressLine1: "1 Test Row",
      city: "Hazaribagh",
      state: "Jharkhand",
      pincode: "825301",
    },
    select: { id: true, slug: true },
  });
  for (const [actor, role] of [[owner, "OUTLET_OWNER"], [rider, "RIDER"]] as const) {
    const r = await prisma.role.findUniqueOrThrow({ where: { slug: role } });
    await prisma.membership.create({ data: { userId: actor.userId, roleId: r.id, outletId: A.id } });
  }
  sku = testId("se-pot").toUpperCase();
  const product = await prisma.product.create({
    data: {
      name: sku,
      slug: sku.toLowerCase(),
      kind: "OUTLET",
      ownerOutletId: A.id,
      status: "PUBLISHED",
      // 3 free + 1 reserved (a checkout not paid yet); 2 more are added below,
      // paid and packed: 6 physically on the shelf.
      variants: { create: { name: "One", sku, price: 250, inventory: { create: { outletId: A.id, available: 3, reserved: 1 } } } },
    },
    include: { variants: true },
  });
  variantId = product.variants[0].id;
  readyId = await delivery("READY", { quantity: 2 });
  // Delivered and cancelled-before-capture orders hold nothing on the shelf.
  await delivery("DELIVERED", { quantity: 5 });
  await delivery("READY", { quantity: 4, captured: false });
}, 120_000);

afterAll(async () => {
  // The customer first: their orders hold the deliveries, stock movements and cash.
  for (const a of [customer, owner, rider]) if (a) await destroyActor(a);
  await prisma.counterSale.deleteMany({ where: { outletId: A.id } });
  await prisma.product.deleteMany({ where: { ownerOutletId: A.id } });
  await prisma.outlet.deleteMany({ where: { id: A.id } });
}, 60_000);

describe("a shelf count is physical", () => {
  test("counting what's there doesn't put paid, packed units back on sale", async () => {
    const r = await callAction(OUTLET, "setOutletStock", [A.slug, variantId, 6, 3], as(owner));
    expect(r.error, JSON.stringify(r.error)).toBeNull();
    expect((await line()).available).toBe(3);
    expect(await prisma.stockMovement.count({ where: { outletId: A.id, variantId } })).toBe(0);
  }, 30_000);

  test("one fewer on the shelf comes off what's free, and is logged", async () => {
    const r = await callAction(OUTLET, "setOutletStock", [A.slug, variantId, 5, 3], as(owner));
    expect(r.error, JSON.stringify(r.error)).toBeNull();
    expect(await line()).toMatchObject({ available: 2, reserved: 1 });
    const moves = await prisma.stockMovement.findMany({ where: { outletId: A.id, variantId } });
    expect(moves.map((m) => [m.kind, m.change])).toEqual([["COUNT", -1]]);
  }, 30_000);

  test("a count from a stale screen asks for a recount", async () => {
    const r = await callAction(OUTLET, "setOutletStock", [A.slug, variantId, 9, 3], as(owner));
    expect(r.error?.message ?? "").toContain("count again");
    expect((await line()).available).toBe(2);
  }, 30_000);

  test("a counter sale only sells what's free, and says what's held", async () => {
    const r = await callAction(
      "lib/actions/counter-sales.ts",
      "recordCounterSale",
      [A.slug, { items: [{ variantId, quantity: 3, unitPrice: 250 }], paymentMode: "CASH" }],
      as(owner)
    );
    expect(r.error?.message ?? "").toContain("Only 2");
    expect(r.error?.message ?? "").toContain("3 more are held for orders");
    expect((await line()).available).toBe(2);
  }, 30_000);

  test("the CSV previews in shelf terms", async () => {
    const r = await callAction(OUTLET, "importOutletStockCsv", [A.slug, `sku,on_the_shelf\n${sku},8`, false], as(owner));
    expect(r.error, JSON.stringify(r.error)).toBeNull();
    const v = r.value as { changes: Array<{ from: number; to: number; free: number }> };
    expect(v.changes).toEqual([expect.objectContaining({ from: 5, to: 8, free: 5 })]);
    expect((await line()).available).toBe(2);
  }, 30_000);

  test("once the delivery is out the door its units aren't held any more", async () => {
    await prisma.delivery.update({ where: { id: readyId }, data: { status: "OUT_FOR_DELIVERY" } });
    const r = await callAction(OUTLET, "setOutletStock", [A.slug, variantId, 3, 2], as(owner));
    expect(r.error, JSON.stringify(r.error)).toBeNull();
    expect((await line()).available).toBe(2);
    await prisma.delivery.update({ where: { id: readyId }, data: { status: "READY" } });
  }, 30_000);

  test("a count short of what's held leaves nothing free and says so", async () => {
    const r = await callAction(OUTLET, "setOutletStock", [A.slug, variantId, 1, 2], as(owner));
    expect(r.error, JSON.stringify(r.error)).toBeNull();
    expect((r.value as { short: number }).short).toBe(2);
    expect((await line()).available).toBe(0);
  }, 30_000);
});

describe("removing a rider", () => {
  let outId = "";
  let waitingId = "";
  let cashDeliveryId = "";
  const membershipId = async () =>
    (await prisma.membership.findFirst({ where: { userId: rider.userId, outletId: A.id }, select: { id: true } }))?.id;

  beforeAll(async () => {
    outId = await delivery("OUT_FOR_DELIVERY", { riderId: rider.userId });
    waitingId = await delivery("PREPARING", { riderId: rider.userId });
    cashDeliveryId = await delivery("DELIVERED", { riderId: rider.userId });
    await prisma.cashCollection.create({
      data: { deliveryId: cashDeliveryId, outletId: A.id, riderId: rider.userId, amount: 1200, mode: "CASH" },
    });
  }, 60_000);

  test("is blocked while a delivery is out or cash isn't handed in, naming both", async () => {
    const r = await callAction(OUTLET, "removeTeamMember", [A.slug, await membershipId()], as(owner));
    expect(r.error?.message ?? "").toContain("1 delivery out");
    expect(r.error?.message ?? "").toContain("₹1,200 cash not handed in");
    expect(await membershipId()).toBeDefined();
    // Nothing was changed by the refused attempt.
    expect((await prisma.delivery.findUniqueOrThrow({ where: { id: waitingId } })).riderId).toBe(rider.userId);
  }, 30_000);

  test("goes through once settled, and unassigns what they hadn't taken out", async () => {
    await prisma.delivery.update({ where: { id: outId }, data: { status: "DELIVERED" } });
    await prisma.cashCollection.update({ where: { deliveryId: cashDeliveryId }, data: { depositedAt: new Date() } });
    const r = await callAction(OUTLET, "removeTeamMember", [A.slug, await membershipId()], as(owner));
    expect(r.error, JSON.stringify(r.error)).toBeNull();
    expect((r.value as { unassigned: number }).unassigned).toBe(1);
    expect(await membershipId()).toBeUndefined();
    expect((await prisma.delivery.findUniqueOrThrow({ where: { id: waitingId } })).riderId).toBeNull();
  }, 30_000);
});

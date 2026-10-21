/**
 * Phase 5: money with partner outlets (docs/MARKETPLACE_PLAN.md §8; PRD
 * §17.3 "settlement after commission and adjustments").
 *
 * A private world at a pincode nobody else serves: partner outlet P with an
 * owner and a rider, its own product in a 10%-commission platform category,
 * and a platform product it stocks at a supply price. A cash-on-delivery
 * order is delivered by P's rider; the ledger must show what P earned net of
 * commission, tax and fees, and the cash its rider kept. Then corrections,
 * a recovery, old cash debt switching COD off, and the gates around it.
 *
 * No Razorpay account is set on P, so nothing leaves for the gateway.
 * Everything is created under the pntest_ namespace and removed in afterAll.
 */

import { test, expect, beforeAll, afterAll, describe } from "bun:test";
import { prisma } from "@/lib/prisma";
import { deliveryEarning, outletBalance, recoverFromOutlet, settleDelivery, sweepCodDebt } from "@/lib/settlement";
import { route } from "@/lib/routing";
import { resolveCoverage } from "@/lib/coverage";
import { callAction, isUnauthorized } from "../harness/action";
import { renderCheck, explain } from "../harness/render";
import { fileIp, pnFetch } from "../harness/net";
import { makeActor, destroyActor, type Actor } from "../harness/session";
import { testId } from "../harness/env";

const IP = fileIp(import.meta.url);
const PIN = "799993";
const ORDERS = "lib/actions/outlet-orders.ts";
const RIDER = "lib/actions/rider.ts";
const FINANCE = "lib/actions/finance.ts";

let admin: Actor;
let owner: Actor;
let rider: Actor;
let customer: Actor;

let P = { id: "", slug: "" };
let marketId = "";
let ruleId = "";
let categoryId = "";
const productIds: string[] = [];
let ownVariant = "";
let platformVariant = "";
let addressId = "";
let deliveryId = "";

const as = (actor: Actor) => ({ cookie: actor.cookie, ip: IP });
const ledger = () => prisma.outletLedgerEntry.findMany({ where: { outletId: P.id }, orderBy: { createdAt: "asc" } });

async function product(name: string, price: number, owner: string | null) {
  const slug = testId(name).toLowerCase();
  const p = await prisma.product.create({
    data: {
      name: slug,
      slug,
      status: "PUBLISHED",
      kind: owner ? "OUTLET" : "PLATFORM",
      ownerOutletId: owner,
      variants: { create: { name: "M", sku: slug.toUpperCase(), price } },
      categories: { create: { categoryId, isPrimary: true } },
    },
    include: { variants: true },
  });
  productIds.push(p.id);
  return p.variants[0].id;
}

beforeAll(async () => {
  [admin, owner, rider, customer] = await Promise.all([
    makeActor("setladmin", "SUPER_ADMIN"),
    makeActor("setlowner"),
    makeActor("setlrider"),
    makeActor("setlcustomer"),
  ]);

  const marketName = testId("setl-market").toLowerCase();
  marketId = (
    await prisma.market.create({ data: { name: marketName, slug: marketName, pincodes: [PIN], codEnabled: true } })
  ).id;

  const name = testId("setl-p");
  P = await prisma.outlet.create({
    data: {
      name,
      slug: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      type: "PARTNER",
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
        slug: testId("setl-fee").toLowerCase(),
        type: "DELIVERY_RULE",
        status: "ACTIVE",
        conditions: {},
        actions: { type: "SET_DELIVERY_FEE", value: 40 },
        priority: 100,
        scopes: { create: [{ scopeType: "OUTLET", scopeId: P.id }] },
      },
    })
  ).id;

  for (const [actor, role] of [
    [owner, "OUTLET_OWNER"],
    [rider, "RIDER"],
  ] as const) {
    const r = await prisma.role.findUniqueOrThrow({ where: { slug: role } });
    await prisma.membership.create({ data: { userId: actor.userId, roleId: r.id, outletId: P.id } });
  }

  const catSlug = testId("setl-cat").toLowerCase();
  categoryId = (await prisma.category.create({ data: { name: catSlug, slug: catSlug, commissionRate: 10 } })).id;
  ownVariant = await product("setl-bonsai", 1200, P.id);
  platformVariant = await product("setl-money", 300, null);
  await prisma.inventory.create({ data: { variantId: ownVariant, outletId: P.id, available: 5 } });
  await prisma.inventory.create({ data: { variantId: platformVariant, outletId: P.id, available: 10, supplyPrice: 150 } });

  addressId = (
    await prisma.address.create({
      data: {
        userId: customer.userId,
        name: "Settlement Customer",
        phone: "9999999997",
        addressLine1: "2 Test Row",
        city: "Testpur",
        state: "Jharkhand",
        pincode: PIN,
        isDefault: true,
      },
    })
  ).id;

  await renderCheck(`/outlet/${P.slug}/orders`, as(owner));
  await renderCheck("/rider", as(rider));
  await renderCheck("/checkout", as(customer));
  await renderCheck("/admin/finance", as(admin));
}, 180_000);

afterAll(async () => {
  for (const a of [customer, owner, rider, admin]) if (a) await destroyActor(a);
  await prisma.outletLedgerEntry.deleteMany({ where: { outletId: P.id } });
  await prisma.commerceRule.deleteMany({ where: { id: ruleId } });
  await prisma.product.deleteMany({ where: { id: { in: productIds } } });
  await prisma.category.deleteMany({ where: { id: categoryId } });
  await prisma.outlet.deleteMany({ where: { id: P.id } });
  if (marketId) await prisma.market.delete({ where: { id: marketId } });
}, 60_000);

describe("what a delivery earns", () => {
  test("the plan's worked example: Bonsai ₹1,200 at 12%, paid online", () => {
    const r = deliveryEarning(
      [{ kind: "OUTLET", unitPaise: 120_000, quantity: 1, supplyPaise: null, commissionPercent: 12 }],
      0,
      true
    );
    // 1200 − 144 commission − 25.92 GST − 12 TCS − 1.20 TDS − 24 gateway
    expect(r.earning).toBe(99_288);
    expect(r.lines[0].commission).toBe(14_400);
  });

  test("platform lines earn their supply price; the fee is the outlet's; cash skips the gateway", () => {
    const lines = [{ kind: "PLATFORM", unitPaise: 30_000, quantity: 2, supplyPaise: 15_000, commissionPercent: 12 }];
    expect(deliveryEarning(lines, 4_000, true).earning).toBe(30_000 + 4_000 - 80);
    expect(deliveryEarning(lines, 4_000, false).earning).toBe(34_000);
  });
});

describe("a partner's cash-on-delivery order", () => {
  test("delivered by its rider, it books the earning and the cash the rider kept", async () => {
    const cart = await prisma.cart.upsert({ where: { userId: customer.userId }, create: { userId: customer.userId }, update: {} });
    await prisma.cartItem.deleteMany({ where: { cartId: cart.id } });
    await prisma.cartItem.createMany({
      data: [
        { cartId: cart.id, variantId: ownVariant, quantity: 1 },
        { cartId: cart.id, variantId: platformVariant, quantity: 2 },
      ],
    });
    const placed = await callAction("lib/actions/payments.ts", "initiatePayment", [{ addressId, paymentMethod: "COD" }], as(customer));
    expect(placed.error, placed.raw.slice(0, 300)).toBeNull();
    expect((placed.value as { error?: string }).error).toBeUndefined();

    const order = await prisma.order.findFirstOrThrow({
      where: { userId: customer.userId },
      orderBy: { createdAt: "desc" },
      include: { deliveries: true },
    });
    expect(order.deliveries).toHaveLength(1);
    deliveryId = order.deliveries[0].id;
    expect(order.deliveries[0].outletId).toBe(P.id);

    for (const step of [
      () => callAction(ORDERS, "acceptOutletDelivery", [P.slug, deliveryId], as(owner)),
      () => callAction(ORDERS, "advanceOutletDelivery", [P.slug, { deliveryId, to: "PREPARING" }], as(owner)),
      () => callAction(ORDERS, "advanceOutletDelivery", [P.slug, { deliveryId, to: "READY" }], as(owner)),
      () => callAction(ORDERS, "assignOutletRider", [P.slug, { deliveryId, riderId: rider.userId }], as(owner)),
      () => callAction(RIDER, "startRiderDelivery", [deliveryId], as(rider)),
    ]) {
      const r = await step();
      expect(r.error, r.raw.slice(0, 300)).toBeNull();
    }
    const d = await prisma.delivery.findUniqueOrThrow({ where: { id: deliveryId } });
    const done = await callAction(RIDER, "completeRiderDelivery", [deliveryId, { otp: d.otp!, cod: "CASH" }], as(rider));
    expect(done.error, done.raw.slice(0, 300)).toBeNull();

    const cash = await prisma.cashCollection.findUniqueOrThrow({ where: { deliveryId } });
    const feePaise = Math.round(Number(d.fee) * 100);
    // Bonsai: 1200 − 120 (10%) − 21.60 GST − 12 TCS − 1.20 TDS; Money Plant: 2 × 150 supply; plus the fee.
    const expected = 120_000 - 12_000 - 2_160 - 1_200 - 120 + 30_000 + feePaise;

    const rows = await ledger();
    expect(rows.map((r) => r.kind)).toEqual(["EARNING", "COD_CASH"]);
    expect(rows[0].amount).toBe(expected);
    expect(rows[1].amount).toBe(-Math.round(Number(cash.amount) * 100));
    expect(await outletBalance(P.id)).toBe(expected - Math.round(Number(cash.amount) * 100));

    const items = await prisma.orderItem.findMany({ where: { deliveryId } });
    expect(Number(items.find((i) => i.variantId === ownVariant)!.commission)).toBe(120);
    expect(Number(items.find((i) => i.variantId === platformVariant)!.supplyPrice)).toBe(150);
  }, 120_000);

  test("settling the same delivery again changes nothing", async () => {
    await settleDelivery(deliveryId);
    expect(await ledger()).toHaveLength(2);
  });

  test("an adjustment needs finance rights, and lands on the balance", async () => {
    const before = await outletBalance(P.id);
    const refused = await callAction(FINANCE, "adjustOutletBalance", [{ outletId: P.id, amount: 100, note: "x" }], as(owner));
    expect(isUnauthorized(refused)).toBe(true);

    const r = await callAction(FINANCE, "adjustOutletBalance", [{ outletId: P.id, amount: 100, note: "Part of the cash paid in" }], as(admin));
    expect(r.error, r.raw.slice(0, 300)).toBeNull();
    expect(await outletBalance(P.id)).toBe(before + 10_000);
  }, 60_000);

  test("a recovery is a debit; with no transfer on hold nothing is reversed", async () => {
    const before = await outletBalance(P.id);
    const reversed = await recoverFromOutlet({ deliveryId, amountPaise: 5_000, reason: "Wilted on arrival", actorId: admin.userId });
    expect(reversed).toBe(0);
    expect(await outletBalance(P.id)).toBe(before - 5_000);
  });

  test("cash still owed after 14 days switches the outlet's COD off", async () => {
    expect(await sweepCodDebt()).not.toContain(P.id);
    await prisma.outletLedgerEntry.updateMany({
      where: { outletId: P.id },
      data: { createdAt: new Date(Date.now() - 15 * 24 * 60 * 60 * 1000) },
    });
    expect(await sweepCodDebt()).toContain(P.id);
    expect((await prisma.outlet.findUniqueOrThrow({ where: { id: P.id } })).codEnabled).toBe(false);
  });
});

describe("gates", () => {
  test("a partner can't go active without the Razorpay account it's paid into", async () => {
    const name = testId("setl-applied");
    const fields = {
      name,
      slug: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      type: "PARTNER" as const,
      addressLine1: "3 Test Row",
      city: "Testpur",
      state: "Jharkhand",
      pincode: PIN,
      prepDays: 0,
      courierEnabled: false,
      courierEtaDaysMin: 4,
      courierEtaDaysMax: 6,
      courierExcludedPrefixes: [],
    };
    const applied = await prisma.outlet.create({ data: { ...fields, status: "APPLIED" } });
    const refused = await callAction("lib/actions/inventory.ts", "updateOutlet", [applied.id, { ...fields, status: "ACTIVE" }], as(admin));
    expect(refused.error?.message).toContain("Razorpay linked account");

    const bad = await callAction(FINANCE, "setOutletRouteAccount", [{ outletId: applied.id, accountId: "nope" }], as(admin));
    expect(bad.error).not.toBeNull();
    const set = await callAction(FINANCE, "setOutletRouteAccount", [{ outletId: applied.id, accountId: "acc_TestAccount01" }], as(admin));
    expect(set.error, set.raw.slice(0, 300)).toBeNull();
    const ok = await callAction("lib/actions/inventory.ts", "updateOutlet", [applied.id, { ...fields, status: "ACTIVE" }], as(admin));
    expect(ok.error, ok.raw.slice(0, 300)).toBeNull();
    await prisma.outlet.delete({ where: { id: applied.id } });
  }, 60_000);

  test("a partner's stock nobody confirmed in 72 hours isn't routed to", async () => {
    const coverage = await resolveCoverage(PIN);
    const line = {
      variantId: platformVariant,
      quantity: 1,
      isBundle: false,
      unitPrice: 30_000,
      productName: "Money",
      product: { name: "Money", kind: "PLATFORM", ownerOutletId: null, deliveryRestriction: "NONE" },
    };
    expect((await route([line], coverage)).groups[0]?.outlet.id).toBe(P.id);
    await prisma.inventory.updateMany({
      where: { variantId: platformVariant, outletId: P.id },
      data: { confirmedAt: new Date(Date.now() - 4 * 24 * 60 * 60 * 1000) },
    });
    try {
      const plan = await route([line], coverage);
      expect(plan.groups).toHaveLength(0);
      expect(plan.unavailable).toHaveLength(1);
    } finally {
      await prisma.inventory.updateMany({ where: { variantId: platformVariant, outletId: P.id }, data: { confirmedAt: new Date() } });
    }
  });
});

describe("pages", () => {
  test("finance renders for an admin; the outlet owner can't open it", async () => {
    const r = await renderCheck("/admin/finance", as(admin));
    expect(r.kind, explain(r)).toBe("ok");
    expect((await renderCheck("/admin/finance", as(owner))).kind).not.toBe("ok");
  }, 30_000);

  test("the owner sees the statement on their earnings page", async () => {
    const r = await renderCheck(`/outlet/${P.slug}/earnings`, as(owner));
    expect(r.kind, explain(r)).toBe("ok");
    expect(r.html).toContain("Cash your rider collected");
  }, 30_000);

  test("the CSV has the delivered lines, for finance only", async () => {
    const anon = await pnFetch("/api/admin/finance/export", { ip: IP });
    expect(anon.status).toBe(403);
    const res = await pnFetch("/api/admin/finance/export", { cookie: admin.cookie, ip: IP });
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text.split("\r\n")[0]).toStartWith("delivered_at,order,");
    expect(text).toContain(deliveryId);
  }, 30_000);
});

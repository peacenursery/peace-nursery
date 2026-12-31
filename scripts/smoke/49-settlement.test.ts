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
 * Partners are paid offline on request, so nothing leaves for the gateway.
 * Everything is created under the pntest_ namespace and removed in afterAll.
 */

import { test, expect, beforeAll, afterAll, describe } from "bun:test";
import { prisma } from "@/lib/prisma";
import { deliveryEarning, ledgerPage, outletBalance, recoverFromOutlet, settleDelivery, sweepCodDebt, walletSummary } from "@/lib/settlement";
import { route } from "@/lib/routing";
import { resolveCoverage } from "@/lib/coverage";
import { checkDeliveryAvailability } from "@/lib/delivery-availability";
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
  await prisma.withdrawalRequest.deleteMany({ where: { outletId: P.id } });
  await prisma.commerceRule.deleteMany({ where: { id: ruleId } });
  await prisma.product.deleteMany({ where: { id: { in: productIds } } });
  await prisma.category.deleteMany({ where: { id: categoryId } });
  await prisma.outlet.deleteMany({ where: { id: P.id } });
  if (marketId) await prisma.market.delete({ where: { id: marketId } });
}, 60_000);

describe("what a delivery earns", () => {
  test("the plan's worked example: Bonsai ₹1,200 at 12%, paid online", () => {
    const r = deliveryEarning(
      [{ kind: "OUTLET", unitPaise: 120_000, quantity: 1, supplyPaise: null, terms: { percent: 12, source: "CATEGORY" as const } }],
      0,
      true
    );
    // 1200 − 144 commission − 25.92 GST − 12 TCS − 1.20 TDS − 24 gateway
    expect(r.earning).toBe(99_288);
    expect(r.lines[0].commission).toBe(14_400);
  });

  test("platform lines earn their supply price; the fee is the outlet's; cash skips the gateway", () => {
    const lines = [{ kind: "PLATFORM", unitPaise: 30_000, quantity: 2, supplyPaise: 15_000, terms: null }];
    expect(deliveryEarning(lines, 4_000, true).earning).toBe(30_000 + 4_000 - 80);
    expect(deliveryEarning(lines, 4_000, false).earning).toBe(34_000);
  });

  test("the outlet's own coupon is its cost, and commission and taxes follow what the customer paid", () => {
    const r = deliveryEarning(
      [{ kind: "OUTLET", unitPaise: 100_000, quantity: 1, supplyPaise: null, terms: { percent: 10, source: "CATEGORY" as const }, shopDiscountPaise: 20_000 }],
      0,
      false
    );
    const line = Object.fromEntries(r.statement.map((s) => [s.kind, s.amount]));
    // Sold 1000, coupon −200, so commission/taxes on 800: 80, 14.40 GST, 8 TCS, 0.80 TDS.
    expect(line).toMatchObject({ SALE: 100_000, SHOP_COUPON: -20_000, COMMISSION: -8_000, COMMISSION_GST: -1_440, TCS: -800, TDS: -80 });
    expect(r.earning).toBe(100_000 - 20_000 - 8_000 - 1_440 - 800 - 80);
  });

  test("a Peace Nursery coupon or points never cost the outlet anything", () => {
    const line = { kind: "OUTLET", unitPaise: 100_000, quantity: 1, supplyPaise: null, terms: { percent: 10, source: "CATEGORY" as const } };
    const plain = deliveryEarning([line], 0, false);
    const discounted = deliveryEarning([{ ...line, platformDiscountPaise: 15_000 }], 0, false);
    expect(discounted.earning).toBe(plain.earning);
    expect(discounted.platformDiscount).toBe(15_000);
  });

  test("paid online, the gateway fee is on what the customer paid, not on Peace Nursery's coupon", () => {
    const line = { kind: "OUTLET", unitPaise: 100_000, quantity: 1, supplyPaise: null, terms: { percent: 10, source: "CATEGORY" as const } };
    const plain = deliveryEarning([line], 0, true);
    const discounted = deliveryEarning([{ ...line, platformDiscountPaise: 15_000 }], 0, true);
    // Customer paid 850 of the 1000: 2% of 850 = 17, not 2% of 1000 = 20.
    expect(plain.gateway).toBe(2_000);
    expect(discounted.gateway).toBe(1_700);
    expect(discounted.earning).toBe(plain.earning + 300);
    // Sale, commission and taxes are on the full price either way.
    const s = Object.fromEntries(discounted.statement.map((x) => [x.kind, x.amount]));
    expect(s).toMatchObject({ SALE: 100_000, COMMISSION: -10_000, PLATFORM_DISCOUNT: 0 });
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

    // Itemised: every line its own kind, so the outlet can see why.
    const rows = await ledger();
    const byKind = Object.fromEntries(rows.map((r) => [r.kind, r.amount]));
    expect(byKind).toEqual({
      SALE: 120_000,
      SUPPLY: 30_000,
      ...(feePaise ? { DELIVERY_FEE: feePaise } : {}),
      COMMISSION: -12_000,
      COMMISSION_GST: -2_160,
      TCS: -1_200,
      TDS: -120,
      // Cash: no gateway fee, and the cash the rider kept comes off.
      COD_CASH: -Math.round(Number(cash.amount) * 100),
    });
    const earned = rows.filter((r) => r.kind !== "COD_CASH").reduce((sum, r) => sum + r.amount, 0);
    expect(earned).toBe(expected);
    expect(await outletBalance(P.id)).toBe(expected - Math.round(Number(cash.amount) * 100));
    // Each line waits for the return window before it can be withdrawn.
    expect(rows.every((r) => r.releaseAt && r.releaseAt > new Date())).toBe(true);

    const items = await prisma.orderItem.findMany({ where: { deliveryId } });
    expect(Number(items.find((i) => i.variantId === ownVariant)!.commission)).toBe(120);
    expect(Number(items.find((i) => i.variantId === platformVariant)!.supplyPrice)).toBe(150);
  }, 120_000);

  test("settling the same delivery again changes nothing", async () => {
    const before = (await ledger()).length;
    await settleDelivery(deliveryId);
    expect(await ledger()).toHaveLength(before);
  });

  test("an adjustment needs finance rights, and lands on the balance", async () => {
    const before = await outletBalance(P.id);
    const refused = await callAction(FINANCE, "adjustOutletBalance", [{ outletId: P.id, amount: 100, note: "x" }], as(owner));
    expect(isUnauthorized(refused)).toBe(true);

    const r = await callAction(FINANCE, "adjustOutletBalance", [{ outletId: P.id, amount: 100, note: "Part of the cash paid in" }], as(admin));
    expect(r.error, r.raw.slice(0, 300)).toBeNull();
    expect(await outletBalance(P.id)).toBe(before + 10_000);
  }, 60_000);

  test("a recovery is a debit on the wallet", async () => {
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
  test("a partner goes active without any payment account", async () => {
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
    // Paid offline from its wallet on request: nothing to set up first.
    const ok = await callAction("lib/actions/inventory.ts", "updateOutlet", [applied.id, { ...fields, status: "ACTIVE" }], as(admin));
    expect(ok.error, ok.raw.slice(0, 300)).toBeNull();
    await prisma.outlet.delete({ where: { id: applied.id } });
  }, 60_000);

  test("a partner's stock nobody confirmed in 72 hours isn't routed to — or shown as in stock", async () => {
    const coverage = await resolveCoverage(PIN);
    const { productId } = await prisma.productVariant.findUniqueOrThrow({
      where: { id: platformVariant },
      select: { productId: true },
    });
    expect((await checkDeliveryAvailability(productId, PIN)).available).toBe(true);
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
      // The pincode check must agree with the cart, not promise stale stock.
      expect(await checkDeliveryAvailability(productId, PIN)).toEqual({ available: false, reason: "Out of stock near you" });
    } finally {
      await prisma.inventory.updateMany({ where: { variantId: platformVariant, outletId: P.id }, data: { confirmedAt: new Date() } });
    }
  });
});

describe("wallet withdrawals, paid offline", () => {
  const WALLET = "lib/actions/outlet-wallet.ts";
  const request = (actor: Actor, amount: number) =>
    callAction(WALLET, "requestOutletWithdrawal", [P.slug, { amount, payoutDetails: "UPI pntest@okbank" }], as(actor));
  const open = () => prisma.withdrawalRequest.findFirst({ where: { outletId: P.id, status: "REQUESTED" } });

  beforeAll(async () => {
    // The dev server compiles actions lazily: load the pages that use them.
    await renderCheck(`/outlet/${P.slug}/earnings`, as(owner));
    await renderCheck("/admin/finance", as(admin));
  }, 120_000);

  test("earnings inside the return window can't be withdrawn", async () => {
    // A fresh credit still inside its window: counted, but not withdrawable.
    const before = await walletSummary(P.id);
    await prisma.outletLedgerEntry.create({
      data: { outletId: P.id, kind: "SALE", amount: 500_000, releaseAt: new Date(Date.now() + 86_400_000) },
    });
    const w = await walletSummary(P.id);
    expect(w.pending - before.pending).toBe(500_000);
    // Only what is already released, less any cash owed beyond what's coming.
    expect(w.available).toBe(before.balance - before.pending);
    expect(w.withdrawable).toBe(Math.max(0, w.available));
    const r = await request(owner, 5_000);
    expect(r.error?.message ?? "").toContain("You can withdraw up to");
  }, 60_000);

  test("once released the owner asks; a rider can't, and nobody can ask twice", async () => {
    await prisma.outletLedgerEntry.updateMany({ where: { outletId: P.id }, data: { releaseAt: new Date(Date.now() - 1000) } });
    const before = await walletSummary(P.id);
    expect(before.withdrawable).toBeGreaterThan(100_000);

    expect(isUnauthorized(await request(rider, 1_000))).toBe(true);
    expect((await request(owner, 50)).error?.message ?? "").toContain("at least");

    const r = await request(owner, 1_000);
    expect(r.error, r.raw.slice(0, 300)).toBeNull();
    const after = await walletSummary(P.id);
    expect(after.requested).toBe(100_000);
    expect(after.withdrawable).toBe(before.withdrawable - 100_000);
    expect(after.balance).toBe(before.balance); // asking moves no money

    expect((await request(owner, 1_000)).error?.message ?? "").toContain("already have a request");
  }, 60_000);

  test("only finance records it paid: one WITHDRAWAL debit, saying how", async () => {
    const req = (await open())!;
    const before = await outletBalance(P.id);
    const pay = (actor: Actor) =>
      callAction(FINANCE, "payWithdrawal", [{ requestId: req.id, method: "BANK_TRANSFER", reference: "UTR123", note: "Monday run" }], as(actor));

    expect(isUnauthorized(await pay(owner))).toBe(true);
    // Not before it's approved: until then the shop could take the money and cancel.
    expect((await pay(admin)).error?.message ?? "").toContain("Approve it first");
    expect(await outletBalance(P.id)).toBe(before);
    expect((await callAction(FINANCE, "agreeWithdrawal", [req.id], as(admin))).error).toBeNull();
    const r = await pay(admin);
    expect(r.error, r.raw.slice(0, 300)).toBeNull();

    expect(await outletBalance(P.id)).toBe(before - 100_000);
    const debit = await prisma.outletLedgerEntry.findFirstOrThrow({ where: { outletId: P.id, kind: "WITHDRAWAL" } });
    expect(debit.amount).toBe(-100_000);
    expect(debit.note).toContain("Bank transfer");
    expect(debit.note).toContain("UTR123");
    const paid = await prisma.withdrawalRequest.findUniqueOrThrow({ where: { id: req.id } });
    expect(paid.status).toBe("PAID");
    expect(paid.decidedBy).toBe(admin.userId);
    expect(await prisma.auditLog.count({ where: { action: "WITHDRAWAL_PAID", resourceId: P.id } })).toBeGreaterThan(0);

    const again = await pay(admin);
    expect(again.error?.message ?? "").toContain("open any more");
    expect(await outletBalance(P.id)).toBe(before - 100_000);
  }, 60_000);

  test("a rejected or cancelled request moves no money and frees the amount", async () => {
    const before = await walletSummary(P.id);
    expect((await request(owner, 1_000)).error).toBeNull();
    const rejected = await callAction(FINANCE, "declineWithdrawal", [{ requestId: (await open())!.id, reason: "Bank details incomplete" }], as(admin));
    expect(rejected.error, rejected.raw.slice(0, 300)).toBeNull();

    expect((await request(owner, 1_000)).error).toBeNull();
    const cancel = await callAction(WALLET, "cancelOutletWithdrawal", [P.slug, (await open())!.id], as(owner));
    expect(cancel.error, cancel.raw.slice(0, 300)).toBeNull();

    expect(await walletSummary(P.id)).toEqual(before);
  }, 60_000);

  test("once approved the shop can't cancel, and it can still be paid once", async () => {
    const before = await walletSummary(P.id);
    expect((await request(owner, 1_000)).error).toBeNull();
    const id = (await open())!.id;
    expect(isUnauthorized(await callAction(FINANCE, "agreeWithdrawal", [id], as(owner)))).toBe(true);
    const yes = await callAction(FINANCE, "agreeWithdrawal", [id], as(admin));
    expect(yes.error, yes.raw.slice(0, 300)).toBeNull();
    // Still held, still one at a time, and no money has moved.
    const held = await walletSummary(P.id);
    expect(held.requested).toBe(100_000);
    expect(held.balance).toBe(before.balance);
    expect((await request(owner, 1_000)).error?.message ?? "").toContain("already have a request");
    const cancel = await callAction(WALLET, "cancelOutletWithdrawal", [P.slug, id], as(owner));
    expect(cancel.error?.message ?? "").toContain("can't be cancelled now");
    const paid = await callAction(FINANCE, "payWithdrawal", [{ requestId: id, method: "UPI", reference: "UPI-1" }], as(admin));
    expect(paid.error, paid.raw.slice(0, 300)).toBeNull();
    expect(await outletBalance(P.id)).toBe(before.balance - 100_000);
  }, 60_000);

  test("a request the wallet no longer covers can't be approved", async () => {
    const { withdrawable } = await walletSummary(P.id);
    expect((await request(owner, withdrawable / 100)).error).toBeNull();
    const id = (await open())!.id;
    const debit = await prisma.outletLedgerEntry.create({ data: { outletId: P.id, kind: "RECOVERY", amount: -100 } });
    const r = await callAction(FINANCE, "agreeWithdrawal", [id], as(admin));
    expect(r.error?.message ?? "").toContain("available now");
    await prisma.outletLedgerEntry.delete({ where: { id: debit.id } });
    await prisma.withdrawalRequest.update({ where: { id }, data: { status: "CANCELLED", decidedAt: new Date() } });
  }, 60_000);

  test("cash the shop still owes can't be withdrawn while its sale waits", async () => {
    const before = await walletSummary(P.id);
    const later = new Date(Date.now() + 86_400_000);
    await prisma.outletLedgerEntry.createMany({
      data: [
        { outletId: P.id, kind: "SALE", amount: 15_000, releaseAt: later, key: "pntest_owed_sale" },
        { outletId: P.id, kind: "COD_CASH", amount: -20_000, releaseAt: later, key: "pntest_owed_cash" },
      ],
    });
    expect((await walletSummary(P.id)).available).toBe(before.available - 5_000);
    await prisma.outletLedgerEntry.deleteMany({ where: { key: { in: ["pntest_owed_sale", "pntest_owed_cash"] } } });
  }, 60_000);

  test("the ledger's running balance ends on the wallet's, and filters don't change it", async () => {
    const all = await ledgerPage({ outletId: P.id, skip: 0, take: 500 });
    expect(all.groups[0].balance).toBe(await outletBalance(P.id));
    expect(all.moneyIn + all.moneyOut).toBe(await outletBalance(P.id));
    // Each row's balance is the one before it plus what it moved.
    all.groups.forEach((g, i) => {
      const net = g.entries.reduce((sum, e) => sum + e.amount, 0);
      expect(g.balance).toBe((all.groups[i + 1]?.balance ?? 0) + net);
    });
    const paid = await ledgerPage({ outletId: P.id, type: "withdrawals", skip: 0, take: 500 });
    expect(paid.groups.length).toBeGreaterThan(0);
    for (const g of paid.groups) {
      expect(g.entries.every((e) => e.kind === "WITHDRAWAL")).toBe(true);
      expect(g.balance).toBe(all.groups.find((a) => a.key === g.key)!.balance);
    }
    const none = await ledgerPage({ outletId: P.id, end: new Date("2020-01-01"), skip: 0, take: 10 });
    expect(none.total).toBe(0);
  });

  test("the ledger CSV: the shop gets its own, never another's", async () => {
    const own = await pnFetch(`/api/ledger?shop=${P.slug}`, as(owner));
    expect(own.status).toBe(200);
    expect((await own.text()).split(/\r?\n/)[0]).toContain("balance_after");
    expect((await pnFetch(`/api/ledger?outlet=${P.id}`, as(owner))).status).toBe(403);
    expect((await pnFetch(`/api/ledger?shop=${P.slug}`, as(rider))).status).toBe(403);
    expect((await pnFetch(`/api/ledger?outlet=${P.id}`, as(admin))).status).toBe(200);
  }, 60_000);

  test("the shop's activity shows who did what, without staff names or bank details", async () => {
    const [own, staff] = await Promise.all([
      renderCheck(`/outlet/${P.slug}/activity?show=money`, as(owner)),
      renderCheck(`/admin/outlets/${P.id}?tab=activity&show=money`, as(admin)),
    ]);
    expect(own.kind, explain(own)).toBe("ok");
    expect(staff.kind, explain(staff)).toBe("ok");
    expect(own.html).toContain("asked to withdraw");
    expect(own.html).not.toContain("pntest@okbank");
    expect(own.html).not.toContain("setladmin");
    const all = await renderCheck("/admin/audit?area=shops", as(admin));
    expect(all.kind, explain(all)).toBe("ok");
  }, 60_000);
});

describe("the shop's own coupon", () => {
  const COUPONS = "lib/actions/outlet-coupons.ts";
  let code = "";
  let ruleId = "";

  beforeAll(async () => {
    await renderCheck(`/outlet/${P.slug}/coupons`, as(owner));
    // An earlier test switched P's COD off for old cash debt.
    await prisma.outlet.update({ where: { id: P.id }, data: { codEnabled: true } });
  }, 120_000);

  afterAll(async () => {
    if (ruleId) await prisma.commerceRule.deleteMany({ where: { id: ruleId } });
  });

  test("owners create it; riders can't", async () => {
    code = testId("SHOP").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20);
    const input = { code, type: "PERCENT", value: 10 };
    expect(isUnauthorized(await callAction(COUPONS, "createOutletCoupon", [P.slug, input], as(rider)))).toBe(true);
    const r = await callAction(COUPONS, "createOutletCoupon", [P.slug, input], as(owner));
    expect(r.error, r.raw.slice(0, 300)).toBeNull();
    const rule = await prisma.commerceRule.findFirstOrThrow({ where: { ownerOutletId: P.id, couponCode: { code } } });
    ruleId = rule.id;
    expect(rule.status).toBe("ACTIVE");
  }, 60_000);

  /** Bonsai ₹1200 (P’s own) + Money Plant 2 × ₹300 (Peace Nursery’s, supplied at ₹150), COD with a coupon, delivered by P. */
  async function deliverWithCoupon(couponCode: string) {
    const cart = await prisma.cart.upsert({ where: { userId: customer.userId }, create: { userId: customer.userId }, update: {} });
    await prisma.cartItem.deleteMany({ where: { cartId: cart.id } });
    await prisma.cartItem.createMany({
      data: [
        { cartId: cart.id, variantId: ownVariant, quantity: 1 },
        { cartId: cart.id, variantId: platformVariant, quantity: 2 },
      ],
    });
    const placed = await callAction(
      "lib/actions/payments.ts",
      "initiatePayment",
      [{ addressId, paymentMethod: "COD", couponCode }],
      as(customer)
    );
    expect(placed.error, placed.raw.slice(0, 300)).toBeNull();
    expect((placed.value as { error?: string }).error).toBeUndefined();

    const order = await prisma.order.findFirstOrThrow({
      where: { userId: customer.userId },
      orderBy: { createdAt: "desc" },
      include: { items: true, deliveries: true },
    });
    const id = order.deliveries[0].id;
    for (const step of [
      () => callAction(ORDERS, "acceptOutletDelivery", [P.slug, id], as(owner)),
      () => callAction(ORDERS, "advanceOutletDelivery", [P.slug, { deliveryId: id, to: "PREPARING" }], as(owner)),
      () => callAction(ORDERS, "advanceOutletDelivery", [P.slug, { deliveryId: id, to: "READY" }], as(owner)),
      () => callAction(ORDERS, "assignOutletRider", [P.slug, { deliveryId: id, riderId: rider.userId }], as(owner)),
      () => callAction(RIDER, "startRiderDelivery", [id], as(rider)),
    ]) {
      const r = await step();
      expect(r.error, r.raw.slice(0, 300)).toBeNull();
    }
    const d = await prisma.delivery.findUniqueOrThrow({ where: { id } });
    const done = await callAction(RIDER, "completeRiderDelivery", [id, { otp: d.otp!, cod: "CASH" }], as(rider));
    expect(done.error, done.raw.slice(0, 300)).toBeNull();
    const ledger = await prisma.outletLedgerEntry.findMany({ where: { deliveryId: id } });
    return { order, lines: Object.fromEntries(ledger.map((e) => [e.kind, e])) };
  }

  test("a Peace Nursery coupon costs the shop nothing, and its statement says so", async () => {
    const platformCode = testId("PLAT").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20);
    const rule = await prisma.commerceRule.create({
      data: {
        name: platformCode,
        slug: platformCode.toLowerCase(),
        type: "COUPON_RULE",
        status: "ACTIVE",
        visibility: "COUPON_REQUIRED",
        conditions: {},
        actions: { type: "PERCENT_DISCOUNT", value: 10 },
        couponCode: { create: { code: platformCode } },
      },
    });
    try {
      const { order, lines } = await deliverWithCoupon(platformCode);
      expect(Number(order.couponDiscount)).toBe(180); // 10% of the whole ₹1800
      expect(order.items.every((i) => Number(i.outletDiscount) === 0)).toBe(true);
      // Full price, full commission: as if there were no coupon.
      expect(lines.SALE.amount).toBe(120_000);
      expect(lines.COMMISSION.amount).toBe(-12_000);
      expect(lines.SHOP_COUPON).toBeUndefined();
      expect(lines.PLATFORM_DISCOUNT.amount).toBe(0);
      expect(lines.PLATFORM_DISCOUNT.note).toContain(platformCode);
      expect(lines.PLATFORM_DISCOUNT.note).toContain("paid by Peace Nursery");
      expect(lines.PLATFORM_DISCOUNT.note).toContain("₹120"); // the bonsai’s share: 1200/1800 of ₹180
    } finally {
      await prisma.commerceRule.delete({ where: { id: rule.id } });
    }
  }, 180_000);

  test("it discounts what the shop sends, and the shop funds it", async () => {
    const { order, lines } = await deliverWithCoupon(code);
    // P sends the whole cart (its bonsai and the Peace Nursery money plants),
    // so 10% of ₹1800: ₹120 on the bonsai, ₹60 on the money plants.
    expect(Number(order.couponDiscount)).toBe(180);
    expect(order.shopCouponCodes).toEqual([code]);
    expect(Number(order.items.find((i) => i.variantId === ownVariant)!.outletDiscount)).toBe(120);
    expect(Number(order.items.find((i) => i.variantId === platformVariant)!.outletDiscount)).toBe(60);

    // Sold 1200, coupon −120 on it and −60 on the supplied plants; commission
    // and taxes on the 1080 paid for the bonsai: 108, 19.44, 10.80, 1.08.
    expect(lines.SALE.amount).toBe(120_000);
    expect(lines.SHOP_COUPON.amount).toBe(-18_000);
    expect(lines.SHOP_COUPON.note).toContain(code);
    expect(lines.COMMISSION.amount).toBe(-10_800);
    expect(lines.COMMISSION_GST.amount).toBe(-1_944);
    expect(lines.TCS.amount).toBe(-1_080);
    expect(lines.TDS.amount).toBe(-108);
    expect(lines.PLATFORM_DISCOUNT).toBeUndefined();
  }, 180_000);

  test("a shop's coupon and Peace Nursery's stack: the shop's first, ours on what's left", async () => {
    const make = async (label: string, owner: string | null) => {
      const c = testId(label).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20);
      const rule = await prisma.commerceRule.create({
        data: {
          name: c,
          slug: c.toLowerCase(),
          type: "COUPON_RULE",
          status: "ACTIVE",
          visibility: "COUPON_REQUIRED",
          conditions: {},
          actions: { type: "PERCENT_DISCOUNT", value: 10 },
          ownerOutletId: owner,
          couponCode: { create: { code: c } },
        },
      });
      return { code: c, id: rule.id };
    };
    const shop = await make("STK", P.id);
    const ours = await make("PNS", null);
    try {
      const { order, lines } = await deliverWithCoupon(`${shop.code},${ours.code}`);
      // Shop: 10% of ₹1800 = ₹180. Ours: 10% of the ₹1620 left = ₹162.
      expect(Number(order.couponDiscount)).toBe(342);
      expect(order.couponCode).toBe(ours.code);
      expect(order.shopCouponCodes).toEqual([shop.code]);
      expect(await prisma.couponRedemption.count({ where: { orderId: order.id } })).toBe(2);
      expect(lines.SHOP_COUPON.amount).toBe(-18_000);
      expect(lines.SHOP_COUPON.note).toContain(shop.code);
      expect(lines.PLATFORM_DISCOUNT.note).toContain(ours.code);
    } finally {
      await prisma.commerceRule.deleteMany({ where: { id: { in: [shop.id, ours.id] } } });
    }
  }, 180_000);

  test("paused, it stops working; outsiders can't switch it back", async () => {
    const r = await callAction(COUPONS, "setOutletCouponStatus", [P.slug, { ruleId, status: "PAUSED" }], as(owner));
    expect(r.error, r.raw.slice(0, 300)).toBeNull();
    expect((await prisma.commerceRule.findUniqueOrThrow({ where: { id: ruleId } })).status).toBe("PAUSED");
    const { validateCoupon } = await import("@/lib/commerce/coupon");
    const ctx = { cart: { items: [], subtotal: 100_000, totalQuantity: 1 }, dateTime: new Date() } as unknown as Parameters<typeof validateCoupon>[1];
    expect((await validateCoupon(code, ctx, 100_000)).error).toBe("Coupon is not active");
    // A customer with no outlet role can't flip it back.
    expect(isUnauthorized(await callAction(COUPONS, "setOutletCouponStatus", [P.slug, { ruleId, status: "ACTIVE" }], as(customer)))).toBe(true);
  }, 60_000);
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
    // LEDGER_KIND_LABELS.COD_CASH: the outlet panel says "delivery person", not "rider".
    expect(r.html).toContain("Cash your delivery person collected");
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

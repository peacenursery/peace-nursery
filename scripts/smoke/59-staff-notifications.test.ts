/**
 * Staff-portal notifications: the business events that put a notice (with
 * its quick-action buttons) in the admin and outlet top bars.
 *
 * In-process, like 49-settlement: a partner outlet asks to be paid, and only
 * staff who can pay it hear, with "Review & pay" first. Then an own outlet's
 * shelf is taken below its low-stock line by a paid order: its team and the
 * stock staff hear once — not again when the payment is confirmed a second
 * time, and not for a later order that keeps it low.
 *
 * Everything is created under the pntest_ namespace and removed in afterAll.
 */

import { test, expect, beforeAll, afterAll, describe } from "bun:test";
import { prisma } from "@/lib/prisma";
import { requestWithdrawal } from "@/lib/settlement";
import { captureOrderInventory } from "@/lib/inventory-reservation";
import { makeActor, destroyActor, makeDelivery, type Actor } from "../harness/session";
import { testId } from "../harness/env";

let finance: Actor;
let support: Actor;
let stockStaff: Actor;
let owner: Actor;
let customer: Actor;

const outletIds: string[] = [];
let partner = "";
let own = { id: "", slug: "" };
let productId = "";
let variantId = "";

async function outlet(label: string, type: "OWN" | "PARTNER") {
  const name = testId(label);
  const o = await prisma.outlet.create({
    data: {
      name,
      slug: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      type,
      status: "ACTIVE",
      addressLine1: "1 Test Row",
      city: "Testpur",
      state: "Jharkhand",
      pincode: "799992",
    },
    select: { id: true, slug: true },
  });
  outletIds.push(o.id);
  const role = await prisma.role.findUniqueOrThrow({ where: { slug: "OUTLET_OWNER" } });
  await prisma.membership.create({ data: { userId: owner.userId, roleId: role.id, outletId: o.id } });
  return o;
}

/** A paid order that took `quantity` at the own outlet: reserved, waiting to be captured. */
async function reservedOrder(quantity: number) {
  const order = await prisma.order.create({
    data: {
      orderNumber: testId("ord").toUpperCase(),
      userId: customer.userId,
      subtotal: 100,
      total: 100,
      status: "CONFIRMED",
      inventoryStatus: "RESERVED",
    },
    select: { id: true },
  });
  const deliveryId = await makeDelivery(order.id, own.id);
  await prisma.orderStockMovement.create({ data: { orderId: order.id, deliveryId, variantId, outletId: own.id, quantity } });
  await prisma.inventory.updateMany({
    where: { variantId, outletId: own.id },
    data: { available: { decrement: quantity }, reserved: { increment: quantity } },
  });
  return order.id;
}

const inbox = (userId: string, type: string) =>
  prisma.notification.findMany({ where: { userId, type }, orderBy: { createdAt: "asc" } });

beforeAll(async () => {
  [finance, support, stockStaff, owner, customer] = await Promise.all([
    makeActor("ntffinance", "FINANCE_MANAGER"),
    makeActor("ntfsupport", "CUSTOMER_SUPPORT"),
    makeActor("ntfstock", "INVENTORY_MANAGER"),
    makeActor("ntfowner"),
    makeActor("ntfcustomer"),
  ]);
  partner = (await outlet("ntf-partner", "PARTNER")).id;
  own = await outlet("ntf-own", "OWN");

  const slug = testId("ntf-money").toLowerCase();
  const p = await prisma.product.create({
    data: { name: "Money Plant", slug, status: "PUBLISHED", variants: { create: { name: '6"', sku: slug.toUpperCase(), price: 300 } } },
    include: { variants: true },
  });
  productId = p.id;
  variantId = p.variants[0].id;
  await prisma.inventory.create({ data: { variantId, outletId: own.id, available: 7, lowStockThreshold: 5 } });
}, 60_000);

afterAll(async () => {
  for (const a of [customer, owner, finance, support, stockStaff]) if (a) await destroyActor(a);
  await prisma.outletLedgerEntry.deleteMany({ where: { outletId: { in: outletIds } } });
  await prisma.withdrawalRequest.deleteMany({ where: { outletId: { in: outletIds } } });
  await prisma.product.deleteMany({ where: { id: productId } });
  await prisma.outlet.deleteMany({ where: { id: { in: outletIds } } });
}, 60_000);

describe("a withdrawal request", () => {
  test("reaches staff who can pay it, with Review & pay first; not the outlet, not support", async () => {
    await prisma.outletLedgerEntry.create({
      data: { outletId: partner, kind: "ADJUSTMENT", amount: 500_000, note: "test credit", releaseAt: new Date(0) },
    });
    await requestWithdrawal({ outletId: partner, amountPaise: 240_000, payoutDetails: "UPI test@upi", actorId: owner.userId });

    const [notice] = await inbox(finance.userId, "WITHDRAWAL");
    expect(notice?.title).toContain("asked for ₹2,400");
    expect(notice?.actions).toEqual([{ label: "Review & pay", href: "/admin/finance" }]);
    expect(notice?.message).not.toContain("test@upi");
    expect(await inbox(support.userId, "WITHDRAWAL")).toHaveLength(0);
    expect(await inbox(owner.userId, "WITHDRAWAL")).toHaveLength(0);
  });
});

describe("low stock", () => {
  test("the order that crosses the line says so, once", async () => {
    // 7 on the shelf, line at 5: taking 3 leaves 4.
    const orderId = await reservedOrder(3);
    await captureOrderInventory(orderId);
    await captureOrderInventory(orderId);

    const team = await inbox(owner.userId, "STOCK");
    expect(team).toHaveLength(1);
    expect(team[0].title).toBe('Running low: Money Plant (6") (4 left)');
    expect(team[0].actions).toEqual([{ label: "Restock", href: `/outlet/${own.slug}/stock` }]);

    const staff = await inbox(stockStaff.userId, "STOCK");
    expect(staff).toHaveLength(1);
    expect((staff[0].actions as Array<{ href: string }>)[0].href).toContain("/admin/stock?");
  });

  test("an order that keeps it low is quiet; one that empties a restocked shelf says out of stock", async () => {
    // 4 left: taking 1 more stays under the line, nothing crossed.
    await captureOrderInventory(await reservedOrder(1));
    expect(await inbox(owner.userId, "STOCK")).toHaveLength(1);

    // Restocked to 6, then all 6 go in one order.
    await prisma.inventory.updateMany({ where: { variantId, outletId: own.id }, data: { available: 6 } });
    await captureOrderInventory(await reservedOrder(6));
    const team = await inbox(owner.userId, "STOCK");
    expect(team).toHaveLength(2);
    expect(team[1].title).toBe('Out of stock: Money Plant (6")');
  });
});

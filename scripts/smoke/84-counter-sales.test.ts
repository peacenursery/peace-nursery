/**
 * Counter sales and the stock history (lib/actions/counter-sales.ts,
 * lib/stock-ledger.ts): a sale in the shop takes stock off the platform's
 * count, can't sell what isn't on the shelf, stays inside its own outlet, and
 * every change lands in StockMovement. Runs against the dev server.
 */

import { test, expect, beforeAll, afterAll, describe } from "bun:test";
import { prisma } from "@/lib/prisma";
import { callAction, isUnauthorized } from "../harness/action";
import { renderCheck, explain } from "../harness/render";
import { fileIp } from "../harness/net";
import { makeActor, destroyActor, type Actor } from "../harness/session";
import { testId } from "../harness/env";

const IP = fileIp(import.meta.url);
const FILE = "lib/actions/counter-sales.ts";

let owner: Actor;
let staff: Actor;
let other: Actor;
const outlets: string[] = [];
let A = { id: "", slug: "" };
let variantId = "";

async function makeOutlet(label: string) {
  const name = testId(label);
  const o = await prisma.outlet.create({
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
  outlets.push(o.id);
  return o;
}

async function join(actor: Actor, outletId: string, roleSlug: string) {
  const role = await prisma.role.findUniqueOrThrow({ where: { slug: roleSlug } });
  await prisma.membership.create({ data: { userId: actor.userId, roleId: role.id, outletId } });
}

const shelf = async () =>
  (await prisma.inventory.findUniqueOrThrow({ where: { variantId_outletId: { variantId, outletId: A.id } } })).available;

beforeAll(async () => {
  [owner, staff, other] = await Promise.all([makeActor("csowner"), makeActor("csstaff"), makeActor("csother")]);
  A = await makeOutlet("cs-a");
  const B = await makeOutlet("cs-b");
  await join(owner, A.id, "OUTLET_OWNER");
  await join(staff, A.id, "OUTLET_STAFF");
  await join(other, B.id, "OUTLET_OWNER");
  const slug = testId("cs-pot");
  const product = await prisma.product.create({
    data: {
      name: slug,
      slug,
      kind: "OUTLET",
      ownerOutletId: A.id,
      status: "PUBLISHED",
      variants: { create: { name: "One", sku: slug.toUpperCase(), price: 250, inventory: { create: { outletId: A.id, available: 5 } } } },
    },
    include: { variants: true },
  });
  variantId = product.variants[0].id;
  for (const path of ["/sales", "/stock/history"]) await renderCheck(`/outlet/${A.slug}${path}`, { cookie: owner.cookie, ip: IP });
}, 120_000);

afterAll(async () => {
  // Sale lines hold their variant (Restrict), so sales go before products.
  await prisma.counterSale.deleteMany({ where: { outletId: { in: outlets } } });
  await prisma.product.deleteMany({ where: { ownerOutletId: { in: outlets } } });
  await prisma.outlet.deleteMany({ where: { id: { in: outlets } } });
  for (const a of [owner, staff, other]) if (a) await destroyActor(a);
}, 60_000);

describe("counter sales", () => {
  let saleId = "";

  test("a sale takes it off the shelf and is in the history", async () => {
    const r = await callAction(
      FILE,
      "recordCounterSale",
      [A.slug, { items: [{ variantId, quantity: 2, unitPrice: 240 }], paymentMode: "UPI", customerName: "Asha" }],
      { cookie: staff.cookie, ip: IP }
    );
    expect(r.error, JSON.stringify(r.error)).toBeNull();
    saleId = (r.value as { id: string }).id;
    expect(await shelf()).toBe(3);
    const sale = await prisma.counterSale.findUniqueOrThrow({ where: { id: saleId }, include: { items: true } });
    expect(Number(sale.total)).toBe(480);
    expect(sale.items).toHaveLength(1);
    const moves = await prisma.stockMovement.findMany({ where: { saleId } });
    expect(moves.map((m) => [m.kind, m.change])).toEqual([["COUNTER_SALE", -2]]);
  }, 30_000);

  test("can't sell more than is on the shelf; nothing is taken", async () => {
    const before = await prisma.counterSale.count({ where: { outletId: A.id } });
    const r = await callAction(FILE, "recordCounterSale", [A.slug, { items: [{ variantId, quantity: 9, unitPrice: 250 }], paymentMode: "CASH" }], {
      cookie: owner.cookie,
      ip: IP,
    });
    expect(r.error).not.toBeNull();
    expect(await shelf()).toBe(3);
    expect(await prisma.counterSale.count({ where: { outletId: A.id } })).toBe(before);
  }, 30_000);

  test("another outlet can't sell this outlet's stock", async () => {
    const r = await callAction(FILE, "recordCounterSale", [A.slug, { items: [{ variantId, quantity: 1, unitPrice: 1 }], paymentMode: "CASH" }], {
      cookie: other.cookie,
      ip: IP,
    });
    expect(isUnauthorized(r) || r.error !== null).toBe(true);
    expect(await shelf()).toBe(3);
  }, 30_000);

  test("voiding puts it back once", async () => {
    const r = await callAction(FILE, "voidCounterSale", [A.slug, saleId, "typed twice"], { cookie: owner.cookie, ip: IP });
    expect(r.error, JSON.stringify(r.error)).toBeNull();
    expect(await shelf()).toBe(5);
    const again = await callAction(FILE, "voidCounterSale", [A.slug, saleId, "typed twice"], { cookie: owner.cookie, ip: IP });
    expect(again.error).not.toBeNull();
    expect(await shelf()).toBe(5);
    const kinds = (await prisma.stockMovement.findMany({ where: { saleId }, orderBy: { createdAt: "asc" } })).map((m) => [m.kind, m.change]);
    expect(kinds).toEqual([["COUNTER_SALE", -2], ["COUNTER_SALE_VOID", 2]]);
  }, 30_000);

  test("pages render for the owner", async () => {
    for (const path of ["/sales", "/stock/history", `/stock/history?item=${variantId}`, "/orders"]) {
      const r = await renderCheck(`/outlet/${A.slug}${path}`, { cookie: owner.cookie, ip: IP });
      expect(r.kind, explain(r)).toBe("ok");
    }
  }, 60_000);
});

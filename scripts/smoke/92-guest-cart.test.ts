/**
 * A cart before signing in, and "Buy now" (lib/cart-lines.ts). What must hold:
 * a visitor's cart is priced but never stored; signing in moves it without
 * doubling anything; nothing unpublished gets in; and "Buy now" orders only
 * its own item and leaves the cart alone.
 *
 * Everything is created under pntest_ and removed in afterAll.
 */

import { test, expect, beforeAll, afterAll } from "bun:test";
import { prisma } from "@/lib/prisma";
import { callAction } from "../harness/action";
import { fileIp, pnFetch } from "../harness/net";
import { makeActor, destroyActor, type Actor } from "../harness/session";
import { testId } from "../harness/env";

const IP = fileIp(import.meta.url);
const CART = "lib/actions/cart.ts";
const COMMERCE = "lib/actions/commerce.ts";
const PIN = "799957";

let customer: Actor;
let outletId = "";
let ruleId = "";
let marketId = "";
let addressId = "";
let plant = "";
let pot = "";
let draft = "";
const productIds: string[] = [];

/** How the browser sends an argument that was left out. */
const NO = "$undefined";
const guest = { ip: IP };
const me = () => ({ ip: IP, cookie: customer.cookie });
const quantities = async () =>
  Object.fromEntries(
    (await prisma.cartItem.findMany({ where: { cart: { userId: customer.userId } } })).map((i) => [i.variantId, i.quantity])
  );

async function makeVariant(label: string, price: number, status: "PUBLISHED" | "DRAFT" = "PUBLISHED") {
  const slug = testId(label).toLowerCase();
  const product = await prisma.product.create({
    data: { name: slug, slug, status, kind: "PLATFORM", variants: { create: { name: "M", sku: slug.toUpperCase(), price } } },
    include: { variants: true },
  });
  productIds.push(product.id);
  await prisma.inventory.create({ data: { variantId: product.variants[0].id, outletId, available: 20 } });
  return product.variants[0].id;
}

beforeAll(async () => {
  customer = await makeActor("guestcart");
  const market = testId("guest-market").toLowerCase();
  marketId = (await prisma.market.create({ data: { name: market, slug: market, pincodes: [PIN], codEnabled: true } })).id;
  const name = testId("guest-outlet");
  const outlet = await prisma.outlet.create({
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
      serviceAreas: { create: { name: "Test area", mode: "PINCODES", pincodes: [PIN], etaDaysMin: 1, etaDaysMax: 2 } },
    },
  });
  outletId = outlet.id;
  const rule = await prisma.commerceRule.create({
    data: {
      name: `${name} fee`,
      slug: testId("guest-fee").toLowerCase(),
      type: "DELIVERY_RULE",
      status: "ACTIVE",
      conditions: {},
      actions: { type: "SET_DELIVERY_FEE", value: 40 },
      priority: 100,
      scopes: { create: [{ scopeType: "OUTLET", scopeId: outletId }] },
    },
  });
  ruleId = rule.id;
  [plant, pot, draft] = [await makeVariant("guest-plant", 200), await makeVariant("guest-pot", 150), await makeVariant("guest-draft", 99, "DRAFT")];
  const address = await prisma.address.create({
    data: { userId: customer.userId, name: "Test", phone: "9876500092", addressLine1: "2 Test Row", city: "Testpur", state: "Jharkhand", pincode: PIN },
  });
  addressId = address.id;
}, 60_000);

afterAll(async () => {
  if (customer) await destroyActor(customer);
  await prisma.commerceRule.deleteMany({ where: { id: ruleId } });
  await prisma.product.deleteMany({ where: { id: { in: productIds } } });
  await prisma.outlet.deleteMany({ where: { id: outletId } });
  await prisma.market.deleteMany({ where: { id: marketId } });
}, 60_000);

test("a visitor's add is checked and not stored", async () => {
  const before = await prisma.cart.count();
  const added = await callAction(CART, "addToCart", [plant, 2], guest);
  expect(added.value).toEqual({ guest: true });
  const refused = await callAction(CART, "addToCart", [draft, 1], guest);
  expect(refused.error?.message ?? "").toContain("no longer available");
  expect(await prisma.cart.count()).toBe(before);
});

test("a visitor's lines are priced; nonsense and drafts aren't", async () => {
  const quote = await callAction(COMMERCE, "calculateCartTotal", [NO, NO, `${plant}:2,${draft}:1`], guest);
  expect((quote.value as { subtotal: number }).subtotal, quote.raw.slice(0, 300)).toBe(400);
  for (const bad of ["x", `${plant}:0`, `${plant}:-2`, `${plant}:1;drop`]) {
    const r = await callAction(COMMERCE, "calculateCartTotal", [NO, NO, bad], guest);
    expect(r.error?.message ?? "", bad).toContain("Pick the items again");
  }
});

test("a visitor can't quote for someone's saved address", async () => {
  const r = await callAction(COMMERCE, "calculateCartTotalForAddress", [addressId, NO, NO, `${plant}:1`], guest);
  expect(r.error).toBeNull();
  expect(r.value).toBeNull();
});

test("signing in moves the cart over without doubling, and only what's sold", async () => {
  await callAction(CART, "addToCart", [plant, 1], me());
  const lines = `${plant}:3,${pot}:2,${draft}:1`;
  for (let i = 0; i < 2; i++) expect((await callAction(CART, "mergeGuestCart", [lines], me())).error).toBeNull();
  expect(await quantities()).toEqual({ [plant]: 3, [pot]: 2 });
});

test("checkout sends a visitor to sign in and back to the same thing", async () => {
  const res = await pnFetch(`/checkout?buy=${plant}:2`, { ip: IP, redirect: "manual" });
  const body = res.headers.get("location") ?? (await res.text());
  expect(body).toContain("/auth/login?next=");
  expect(decodeURIComponent(decodeURIComponent(body))).toContain(`/checkout?buy=${plant}:2`);
});

test("Buy now orders only its item and leaves the cart as it was", async () => {
  const before = await quantities();
  const placed = await callAction("lib/actions/payments.ts", "initiatePayment", [{ addressId, paymentMethod: "COD", buy: `${pot}:1` }], me());
  expect(placed.error, placed.raw.slice(0, 300)).toBeNull();
  expect((placed.value as { error?: string }).error).toBeUndefined();
  const order = await prisma.order.findFirstOrThrow({ where: { userId: customer.userId }, include: { items: true } });
  expect(order.items.map((i) => [i.variantId, i.quantity])).toEqual([[pot, 1]]);
  expect(Number(order.total)).toBe(190);
  expect(await quantities()).toEqual(before);
});

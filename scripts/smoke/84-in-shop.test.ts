/**
 * Buying inside a shop by QR (lib/in-shop.ts): shop prices, shop-only
 * products, the shop cart, billing it at the counter, and paying online to
 * collect. What must hold: online and shop items never mix, a shop price
 * never reaches a delivery, one cart is paid for once, and the money adds up
 * for a partner while our own shops are charged nothing.
 *
 * One partner (P) and one of our own shops (O), under pntest_.
 */

import { test, expect, beforeAll, afterAll, describe } from "bun:test";
import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { cancelUnpaidOrder } from "@/lib/inventory-reservation";
import { callAction, isUnauthorized } from "../harness/action";
import { renderCheck } from "../harness/render";
import { fileIp, pnFetch, pnPostJson } from "../harness/net";
import { makeActor, destroyActor, type Actor } from "../harness/session";
import { testId } from "../harness/env";

const IP = fileIp(import.meta.url);
const SHOP = "lib/actions/in-shop.ts";
const TILL = "lib/actions/counter-sales.ts";
const ORDERS = "lib/actions/outlet-orders.ts";
const OUTLET = "lib/actions/outlet.ts";

let owner: Actor;
let ownOwner: Actor;
let customer: Actor;
let other: Actor;
let admin: Actor;
type Shop = { id: string; slug: string };
let P: Shop;
let O: Shop;
type Line = { productId: string; slug: string; variantId: string; code: string };
let both: Line; // P's own, ₹500 online, ₹400 in the shop
let shopOnly: Line; // P's own, only in the shop, ₹250
let onlineOnly: Line; // P's own, ₹100
let supplied: Line; // platform, ₹300 online, P is paid ₹150 and charges ₹200
let ours: Line; // the same platform product at O
const products: string[] = [];
let categoryId = "";

/** A phone: its own shop-cart cookie, signed in or not. */
const phone = (who?: Actor) => {
  const visitor = crypto.randomBytes(16).toString("hex");
  return { visitor, opts: { cookie: [who?.cookie, `pn_shop=${visitor}`].filter(Boolean).join("; "), ip: IP } };
};
type Phone = ReturnType<typeof phone>;
const as = (a: Actor) => ({ cookie: a.cookie, ip: IP });
const add = (p: Phone, code: string, quantity = 1) => callAction(SHOP, "addToShopCart", [code, quantity], p.opts);
const cartOf = (p: Phone, shop: Shop) =>
  prisma.shopCart.findFirst({ where: { visitor: p.visitor, outletId: shop.id }, orderBy: { createdAt: "desc" }, include: { items: true, order: { include: { deliveries: true, items: true, payments: true } } } });
const stock = (l: Line, shop: Shop) => prisma.inventory.findUniqueOrThrow({ where: { variantId_outletId: { variantId: l.variantId, outletId: shop.id } } });
const setStock = (l: Line, shop: Shop, available: number) =>
  prisma.inventory.update({ where: { variantId_outletId: { variantId: l.variantId, outletId: shop.id } }, data: { available } });
const bill = (who: Actor, shop: Shop, code: string, l: Line, quantity: number, unitPrice: number) =>
  callAction(TILL, "recordCounterSale", [shop.slug, { items: [{ variantId: l.variantId, quantity, unitPrice }], paymentMode: "CASH", shopCartCode: code }], as(who));

/** Start paying online. Cashfree's sandbox may be unreachable: the order exists either way. */
const pay = (p: Phone, shop: Shop, total: number) => callAction(SHOP, "payForPickup", [shop.slug, total], p.opts);

/** What Cashfree sends when the money lands. */
async function paid(orderId: string, amount: number) {
  const gatewayOrderId = `pn_${orderId}`;
  if (!(await prisma.payment.count({ where: { gatewayOrderId } }))) {
    await prisma.payment.create({ data: { orderId, gatewayOrderId, amount, status: "PENDING" } });
  }
  const body = JSON.stringify({
    type: "PAYMENT_SUCCESS_WEBHOOK",
    data: { order: { order_id: gatewayOrderId, order_amount: amount }, payment: { cf_payment_id: testId("cf"), payment_status: "SUCCESS", payment_amount: amount, payment_group: "upi" } },
  });
  const timestamp = String(Date.now());
  const signature = crypto.createHmac("sha256", process.env.CASHFREE_SECRET_KEY!).update(timestamp + body).digest("base64");
  const res = await pnPostJson("/api/cashfree/webhook", body, { ip: IP, headers: { "x-webhook-signature": signature, "x-webhook-timestamp": timestamp } });
  expect(res.status).toBe(200);
}

/** A paid pickup of one line, ready for the counter. */
async function pickup(l: Line, shop: Shop, price: number) {
  const p = phone(customer);
  expect((await add(p, l.code)).error).toBeNull();
  await pay(p, shop, price);
  const cart = await cartOf(p, shop);
  expect(cart?.status).toBe("ORDERED");
  await paid(cart!.orderId!, price);
  const order = await prisma.order.findUniqueOrThrow({ where: { id: cart!.orderId! }, include: { deliveries: true } });
  return { p, order, delivery: order.deliveries[0] };
}

async function product(name: string, ownerOutletId: string | null, data: { price: number; shopPrice?: number; sellChannel?: string }): Promise<Omit<Line, "code">> {
  const slug = testId(name).toLowerCase();
  const p = await prisma.product.create({
    data: {
      name: slug,
      slug,
      status: "PUBLISHED",
      kind: ownerOutletId ? "OUTLET" : "PLATFORM",
      ownerOutletId,
      sellChannel: data.sellChannel ?? "BOTH",
      variants: { create: { name: "M", sku: slug.toUpperCase(), price: data.price, shopPrice: data.shopPrice } },
      categories: { create: { categoryId, isPrimary: true } },
    },
    include: { variants: true },
  });
  products.push(p.id);
  return { productId: p.id, slug, variantId: p.variants[0].id };
}
const stocked = async (l: Omit<Line, "code">, shop: Shop, data: { supplyPrice?: number; shopPrice?: number } = {}): Promise<Line> => ({
  ...l,
  code: (await prisma.inventory.create({ data: { variantId: l.variantId, outletId: shop.id, available: 50, listingStatus: "APPROVED", ...data } })).qrCode,
});

async function shop(label: string, type: string, who: Actor): Promise<Shop> {
  const name = testId(label);
  const o = await prisma.outlet.create({
    data: { name, slug: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"), type, status: "ACTIVE", addressLine1: "1 Test Row", city: "Testpur", state: "Jharkhand", pincode: "799991" },
    select: { id: true, slug: true },
  });
  const role = await prisma.role.findUniqueOrThrow({ where: { slug: "OUTLET_OWNER" } });
  await prisma.membership.create({ data: { userId: who.userId, roleId: role.id, outletId: o.id } });
  return o;
}

beforeAll(async () => {
  [owner, ownOwner, customer, other, admin] = await Promise.all([
    makeActor("shopowner"),
    makeActor("shopours"),
    makeActor("shopcustomer"),
    makeActor("shopother"),
    makeActor("shopadmin", "SUPER_ADMIN"),
  ]);
  const cat = testId("shop-cat").toLowerCase();
  categoryId = (await prisma.category.create({ data: { name: cat, slug: cat, commissionRate: 10 } })).id;
  P = await shop("shop-p", "PARTNER", owner);
  O = await shop("shop-o", "OWN", ownOwner);
  both = await stocked(await product("shop-both", P.id, { price: 500, shopPrice: 400 }), P);
  shopOnly = await stocked(await product("shop-hidden", P.id, { price: 250, shopPrice: 250, sellChannel: "SHOP" }), P);
  onlineOnly = await stocked(await product("shop-online", P.id, { price: 100, sellChannel: "ONLINE" }), P);
  const platform = await product("shop-platform", null, { price: 300 });
  supplied = await stocked(platform, P, { supplyPrice: 150, shopPrice: 200 });
  ours = await stocked(platform, O);
  // Compile the pages whose actions are called below.
  await renderCheck(`/q/${both.code}`, { ip: IP });
  await renderCheck(`/q/cart/${P.slug}`, { ip: IP });
  await renderCheck(`/outlet/${P.slug}/sales`, as(owner));
  await renderCheck(`/outlet/${P.slug}/orders`, as(owner));
  await renderCheck(`/outlet/${P.slug}/listings`, as(owner));
  await renderCheck(`/outlet/${P.slug}/products/${both.productId}`, as(owner));
  await renderCheck("/shop", { ip: IP });
}, 180_000);

afterAll(async () => {
  const orders = await prisma.order.findMany({ where: { deliveries: { some: { outletId: { in: [P.id, O.id] } } } }, select: { id: true } });
  await prisma.outletLedgerEntry.deleteMany({ where: { outletId: { in: [P.id, O.id] } } });
  await prisma.order.deleteMany({ where: { id: { in: orders.map((o) => o.id) } } });
  await prisma.counterSale.deleteMany({ where: { outletId: { in: [P.id, O.id] } } });
  await prisma.product.deleteMany({ where: { id: { in: products } } });
  await prisma.outlet.deleteMany({ where: { id: { in: [P.id, O.id] } } });
  await prisma.category.deleteMany({ where: { id: categoryId } });
  for (const a of [owner, ownOwner, customer, other, admin]) if (a) await destroyActor(a);
}, 60_000);

describe("scanning", () => {
  test("shows that shop's price and never the online one", async () => {
    const page = await renderCheck(`/q/${both.code}`, { ip: IP });
    expect(page.kind).toBe("ok");
    expect(page.visible).toContain("₹400");
    expect(page.visible).not.toContain("₹500");
    expect(page.html).toMatch(/name="robots" content="noindex/);
    // The same platform product costs what each shop charges.
    expect((await renderCheck(`/q/${supplied.code}`, { ip: IP })).visible).toContain("₹200");
    expect((await renderCheck(`/q/${ours.code}`, { ip: IP })).visible).toContain("₹300");
  }, 60_000);

  test("opens nothing for an online-only product, a made-up code, or a shop that's closed", async () => {
    expect((await pnFetch(`/q/${onlineOnly.code}`, { ip: IP })).status).toBe(404);
    expect((await pnFetch("/q/aaaaaaaaaaaa", { ip: IP })).status).toBe(404);
    await prisma.outlet.update({ where: { id: P.id }, data: { status: "SUSPENDED" } });
    try {
      expect((await pnFetch(`/q/${both.code}`, { ip: IP })).status).toBe(404);
      expect((await add(phone(), both.code)).error?.message ?? "").toContain("isn't sold here");
    } finally {
      await prisma.outlet.update({ where: { id: P.id }, data: { status: "ACTIVE" } });
    }
  }, 60_000);
});

describe("shop-only products", () => {
  test("are not found anywhere on the website", async () => {
    expect((await pnFetch(`/shop/${shopOnly.slug}`, { ip: IP })).status).toBe(404);
    for (const path of [`/api/search?q=${shopOnly.slug}`, `/search?q=${shopOnly.slug}`, `/store/${P.slug}`, "/sitemap.xml"]) {
      const text = await (await pnFetch(path, { ip: IP })).text();
      expect(text.includes(`/shop/${shopOnly.slug}`), path).toBe(false);
    }
    expect((await renderCheck(`/q/${shopOnly.code}`, { ip: IP })).visible).toContain("₹250");
  }, 60_000);

  test("can't be put in the online cart, or stay in a wishlist", async () => {
    await callAction("lib/actions/cart.ts", "addToCart", [shopOnly.variantId, 1], as(customer));
    expect(await prisma.cartItem.count({ where: { cart: { userId: customer.userId }, variantId: shopOnly.variantId } })).toBe(0);
    await prisma.wishlistItem.create({ data: { userId: customer.userId, productId: shopOnly.productId } });
    const page = await renderCheck("/account/wishlist", as(customer));
    expect(page.visible.includes(shopOnly.slug)).toBe(false);
  }, 60_000);
});

describe("the shop cart", () => {
  test("keeps two shops apart, and never holds more than the shelf", async () => {
    const p = phone();
    await add(p, both.code, 2);
    await add(p, shopOnly.code, 1);
    await add(p, ours.code, 1);
    expect((await cartOf(p, P))!.items.length).toBe(2);
    expect((await cartOf(p, O))!.items.length).toBe(1);
    expect((await add(p, both.code, 49)).error?.message ?? "").toContain("Only 50 left here, and 2 are in your cart");
    expect((await cartOf(p, P))!.code).toMatch(/^[2-9A-HJ-KM-NP-Z]{6}$/);
  }, 60_000);

  test("two taps at once make one cart", async () => {
    const p = phone();
    await Promise.all([add(p, both.code), add(p, both.code), add(p, shopOnly.code)]);
    const carts = await prisma.shopCart.findMany({ where: { visitor: p.visitor }, include: { items: true } });
    expect(carts.length).toBe(1);
    expect(carts[0].items.find((i) => i.variantId === both.variantId)!.quantity).toBe(2);
  }, 60_000);

  test("can't be changed from another phone", async () => {
    const p = phone();
    await add(p, both.code, 2);
    const item = (await cartOf(p, P))!.items[0];
    await callAction(SHOP, "setShopCartQuantity", [P.slug, item.id, 0], phone().opts);
    expect((await cartOf(p, P))!.items.length).toBe(1);
    await callAction(SHOP, "setShopCartQuantity", [P.slug, item.id, 0], p.opts);
    expect((await cartOf(p, P))!.items.length).toBe(0);
  }, 60_000);

  test("ends when the visit does", async () => {
    const p = phone();
    await add(p, both.code);
    const cart = (await cartOf(p, P))!;
    await prisma.shopCart.update({ where: { id: cart.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await renderCheck(`/q/cart/${P.slug}`, p.opts)).visible).toContain("Nothing here yet");
    expect((await renderCheck(`/outlet/${P.slug}/sales?cart=${cart.code}`, as(owner))).visible).toContain("expired");
  }, 60_000);
});

describe("paying at the counter", () => {
  test("bills the cart once, takes the stock, and only in its own shop", async () => {
    const p = phone();
    await add(p, both.code, 2);
    const { code } = (await cartOf(p, P))!;
    const before = (await stock(both, P)).available;

    expect((await renderCheck(`/outlet/${O.slug}/sales?cart=${code}`, as(ownOwner))).visible).toContain("No cart with that code");
    expect((await bill(ownOwner, O, code, ours, 1, 300)).error?.message ?? "").toContain("already billed");
    expect(isUnauthorized(await bill(ownOwner, P, code, both, 2, 400))).toBe(true);
    expect((await renderCheck(`/outlet/${P.slug}/sales?cart=${code}`, as(owner))).visible).toContain(`Cart ${code}`);

    const both2 = await Promise.all([bill(owner, P, code, both, 2, 400), bill(owner, P, code, both, 2, 400)]);
    expect(both2.filter((r) => r.error === null).length).toBe(1);
    expect((await stock(both, P)).available).toBe(before - 2);

    const cart = (await cartOf(p, P))!;
    const sale = await prisma.counterSale.findUniqueOrThrow({ where: { id: cart.saleId! } });
    expect([cart.status, Number(sale.total)]).toEqual(["BILLED", 800]);
    expect((await renderCheck(`/q/cart/${P.slug}`, p.opts)).visible).toContain(`CS-${sale.number}`);
    // The partner took the money at its own counter: nothing is owed either way.
    expect(await prisma.outletLedgerEntry.count({ where: { outletId: P.id } })).toBe(0);
  }, 90_000);

  test("a sale that can't go through leaves the cart open", async () => {
    const p = phone();
    await add(p, shopOnly.code, 1);
    const { code } = (await cartOf(p, P))!;
    expect((await bill(owner, P, code, shopOnly, 5000, 250)).error?.message ?? "").toContain("free to sell here");
    expect((await cartOf(p, P))!.status).toBe("OPEN");
  }, 60_000);
});

describe("paying online to collect", () => {
  test("needs a sign-in, and the price that was shown", async () => {
    const guest = phone();
    await add(guest, both.code);
    expect((await pay(guest, P, 400)).error?.message ?? "").toContain("Sign in");
    const p = phone(customer);
    await add(p, both.code);
    // Neither the online price nor a made-up one gets an order.
    for (const wrong of [500, 1]) expect(JSON.stringify((await pay(p, P, wrong)).value)).toContain("price just changed");
    expect((await cartOf(p, P))!.status).toBe("OPEN");
  }, 60_000);

  test("makes an order with no address and no fee, and the partner earns its share at handover", async () => {
    const before = await stock(both, P);
    const { p, order, delivery } = await pickup(both, P, 400);
    expect([order.addressId, Number(order.deliveryFee), Number(order.total), order.status]).toEqual([null, 0, 400, "CONFIRMED"]);
    expect([delivery.mode, delivery.status, delivery.outletId]).toEqual(["PICKUP", "ACCEPTED", P.id]);
    expect((await stock(both, P)).available).toBe(before.available - 1);

    // The code shows to the buyer, and the shop is told how it's collected.
    expect((await renderCheck(`/account/orders/${order.id}`, as(customer))).visible).toContain(order.deliveryOtp!.split("").join(" "));
    const row = await renderCheck(`/outlet/${P.slug}/orders/${delivery.id}`, as(owner));
    expect(row.visible).toContain("bought in your shop");
    expect(row.html.includes(`"${order.deliveryOtp}"`)).toBe(false);
    expect((await renderCheck(`/q/cart/${P.slug}`, p.opts)).visible).toContain("Paid online");

    // Nobody can take it anywhere else.
    const cart = (await cartOf(p, P))!;
    expect((await bill(owner, P, cart.code, both, 1, 400)).error?.message ?? "").toContain("paying for it online");
    expect((await callAction(ORDERS, "advanceOutletDelivery", [P.slug, { deliveryId: delivery.id, to: "OUT_FOR_DELIVERY" }], as(owner))).error).not.toBeNull();
    expect((await callAction("lib/actions/deliveries.ts", "reassignDelivery", [{ deliveryId: delivery.id, outletId: O.id, reason: "test" }], as(admin))).error?.message ?? "").toContain("bought this in the shop");

    const wrong = order.deliveryOtp === "1234" ? "4321" : "1234";
    expect((await callAction(ORDERS, "handOverOutletPickup", [P.slug, delivery.id, wrong], as(owner))).error?.message ?? "").toContain("isn't right");
    expect((await callAction(ORDERS, "handOverOutletPickup", [O.slug, delivery.id, order.deliveryOtp], as(ownOwner))).error?.message ?? "").toContain("isn't waiting");
    expect((await callAction(ORDERS, "handOverOutletPickup", [P.slug, delivery.id, order.deliveryOtp], as(owner))).error).toBeNull();
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("DELIVERED");

    const ledger = await prisma.outletLedgerEntry.findMany({ where: { deliveryId: delivery.id } });
    const of = (kind: string) => ledger.filter((e) => e.kind === kind).reduce((n, e) => n + e.amount, 0);
    expect(of("SALE")).toBe(400_00);
    expect(of("COMMISSION")).toBe(-40_00);
  }, 120_000);

  test("costs our own shop nothing", async () => {
    const { order, delivery } = await pickup(ours, O, 300);
    expect((await callAction(ORDERS, "handOverOutletPickup", [O.slug, delivery.id, order.deliveryOtp], as(ownOwner))).error).toBeNull();
    expect(await prisma.outletLedgerEntry.count({ where: { outletId: O.id } })).toBe(0);
    const sales = await renderCheck(`/outlet/${O.slug}/earnings`, as(ownOwner));
    expect(sales.visible).toContain("All sales");
    expect(sales.visible).toContain("₹300");
  }, 90_000);

  test("won't sell our product for less than the partner is paid", async () => {
    const low = await callAction(OUTLET, "saveListing", [P.slug, { variantId: supplied.variantId, supplyPrice: 150, shopPrice: 160, available: 50 }], as(owner));
    expect(low.error?.message ?? "").toContain("at least ₹174");
    expect(Number((await stock(supplied, P)).shopPrice)).toBe(200);
    // One that slipped in some other way still can't be paid for online.
    await prisma.inventory.update({ where: { variantId_outletId: { variantId: supplied.variantId, outletId: P.id } }, data: { shopPrice: 140 } });
    const p = phone(customer);
    await add(p, supplied.code);
    expect(JSON.stringify((await pay(p, P, 140)).value)).toContain("only be paid for at the counter");
    expect((await cartOf(p, P))!.status).toBe("OPEN");
    // Under a paisa is stored as ₹0, which would be "free" to buy and still pay the partner in full.
    const zero = await callAction(OUTLET, "saveListing", [P.slug, { variantId: supplied.variantId, supplyPrice: 150, shopPrice: 0.001, available: 50 }], as(owner));
    expect(zero.error?.message ?? "").toContain("greater than zero");
    await prisma.inventory.update({ where: { variantId_outletId: { variantId: supplied.variantId, outletId: P.id } }, data: { shopPrice: 0 } });
    await add(p, both.code);
    expect(JSON.stringify((await pay(p, P, 400)).value)).toContain("only be paid for at the counter");
    await prisma.inventory.update({ where: { variantId_outletId: { variantId: supplied.variantId, outletId: P.id } }, data: { shopPrice: 200 } });
  }, 60_000);

  test("two people after the last one: one gets it", async () => {
    await setStock(shopOnly, P, 1);
    const [a, b] = [phone(customer), phone(other)];
    await Promise.all([add(a, shopOnly.code), add(b, shopOnly.code)]);
    await Promise.all([pay(a, P, 250), pay(b, P, 250)]);
    const carts = await Promise.all([cartOf(a, P), cartOf(b, P)]);
    expect(carts.map((c) => c!.status).sort()).toEqual(["OPEN", "ORDERED"]);
    expect((await stock(shopOnly, P)).available).toBe(0);
    await setStock(shopOnly, P, 50);
  }, 60_000);

  test("the counter and the phone can't both take one cart", async () => {
    const p = phone(other);
    await add(p, both.code);
    const { code } = (await cartOf(p, P))!;
    await Promise.all([pay(p, P, 400), bill(owner, P, code, both, 1, 400)]);
    const cart = (await cartOf(p, P))!;
    // Exactly one of them, never both.
    expect(Boolean(cart.saleId) !== Boolean(cart.orderId)).toBe(true);
  }, 60_000);

  test("an unpaid try gives the cart and the stock back", async () => {
    const p = phone(other);
    await add(p, both.code, 3);
    const before = (await stock(both, P)).available;
    await pay(p, P, 1200);
    expect((await stock(both, P)).available).toBe(before - 3);
    const orderId = (await cartOf(p, P))!.orderId!;
    // Not from someone else's sign-in, even with this phone's cart.
    const thief = { cookie: `${customer.cookie}; pn_shop=${p.visitor}`, ip: IP };
    expect((await callAction(SHOP, "retryShopCart", [P.slug], thief)).error?.message ?? "").toContain("account you were paying from");
    expect((await callAction(SHOP, "retryShopCart", [P.slug], p.opts)).error).toBeNull();
    expect((await cartOf(p, P))!.status).toBe("OPEN");
    expect((await stock(both, P)).available).toBe(before);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe("CANCELLED");
  }, 60_000);

  test("money that lands as the cart is reopened keeps the order", async () => {
    const p = phone(other);
    await add(p, both.code);
    await pay(p, P, 400);
    const orderId = (await cartOf(p, P))!.orderId!;
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe("PENDING");
    await prisma.order.update({ where: { id: orderId }, data: { status: "CONFIRMED" } });
    expect(await cancelUnpaidOrder(orderId, "test")).toBe(false);
    expect((await callAction(SHOP, "retryShopCart", [P.slug], p.opts)).error).toBeNull();
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe("CONFIRMED");
    expect((await cartOf(p, P))!.status).toBe("ORDERED");
  }, 60_000);

  test("the shop can't keep guessing the customer's code", async () => {
    const { order, delivery } = await pickup(both, P, 400);
    const wrong = order.deliveryOtp === "1234" ? "4321" : "1234";
    for (let i = 0; i < 10; i++) await callAction(ORDERS, "handOverOutletPickup", [P.slug, delivery.id, wrong], as(owner));
    const { deliveryOtp } = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect((await callAction(ORDERS, "handOverOutletPickup", [P.slug, delivery.id, deliveryOtp], as(owner))).error?.message ?? "").toContain("Too many codes tried");
    expect((await prisma.delivery.findUniqueOrThrow({ where: { id: delivery.id } })).status).not.toBe("DELIVERED");
  }, 60_000);

  test("one that can't be handed over is refunded in full and back on the shelf", async () => {
    const { p, order, delivery } = await pickup(both, P, 400);
    const before = (await stock(both, P)).available;
    expect((await callAction(ORDERS, "refundOutletPickup", [O.slug, delivery.id, "not mine"], as(ownOwner))).error?.message ?? "").toContain("isn't waiting");
    expect((await callAction(ORDERS, "refundOutletPickup", [P.slug, delivery.id, "The pot broke"], as(owner))).error).toBeNull();
    const refunds = await prisma.refund.findMany({ where: { orderId: order.id } });
    expect(refunds.reduce((n, r) => n + Number(r.amount), 0)).toBe(400);
    expect((await stock(both, P)).available).toBe(before + 1);
    // Paid once: that cart never opens again.
    await callAction(SHOP, "retryShopCart", [P.slug], p.opts);
    expect((await cartOf(p, P))!.status).toBe("ORDERED");
    expect((await callAction(ORDERS, "handOverOutletPickup", [P.slug, delivery.id, order.deliveryOtp], as(owner))).error?.message ?? "").toContain("isn't waiting");
  }, 90_000);
});

describe("setting prices", () => {
  const sizes = (l: Line, price: number, shopPrice: number | null) => [{ variantId: l.variantId, price, comparePrice: null, shopPrice }];

  test("only on your own products, and never a size of someone else's", async () => {
    expect((await callAction(OUTLET, "setOutletSelling", [O.slug, both.productId, { channel: "BOTH", sizes: sizes(both, 1, null) }], as(ownOwner))).error?.message ?? "").toContain("not found");
    expect((await callAction(OUTLET, "setOutletSelling", [P.slug, both.productId, { channel: "BOTH", sizes: sizes(ours, 1, null) }], as(owner))).error?.message ?? "").toContain("isn't on this product");
  }, 60_000);

  test("shop only takes it off the website at once, and the change is kept", async () => {
    const set = (channel: string, price: number, shopPrice: number | null) =>
      callAction(OUTLET, "setOutletSelling", [P.slug, both.productId, { channel, sizes: sizes(both, price, shopPrice) }], as(owner));
    expect((await set("SHOP", 380, null)).error).toBeNull();
    const v = await prisma.productVariant.findUniqueOrThrow({ where: { id: both.variantId } });
    expect([Number(v.price), Number(v.shopPrice)]).toEqual([380, 380]);
    expect((await pnFetch(`/shop/${both.slug}`, { ip: IP })).status).toBe(404);
    expect((await set("ONLINE", 500, 1)).error).toBeNull();
    expect((await prisma.productVariant.findUniqueOrThrow({ where: { id: both.variantId } })).shopPrice).toBeNull();
    expect((await pnFetch(`/q/${both.code}`, { ip: IP })).status).toBe(404);
    expect((await set("BOTH", 500, 400)).error).toBeNull();
    const fields = (await prisma.productChange.findMany({ where: { productId: both.productId } })).map((c) => c.field);
    expect(fields).toContain("SELL_CHANNEL");
    expect(fields).toContain("SHOP_PRICE");
  }, 60_000);
});

test("the QR page lists only what this shop sells in the shop", async () => {
  const page = await renderCheck(`/outlet/${P.slug}/qr`, as(owner));
  expect(page.kind).toBe("ok");
  expect(page.html).toContain(both.code);
  expect(page.html).not.toContain(onlineOnly.code);
  expect(page.html).not.toContain(ours.code);
}, 60_000);

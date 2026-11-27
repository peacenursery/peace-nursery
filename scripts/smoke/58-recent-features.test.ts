/**
 * What landed after Phase 7 (commits 1eea680, 255b91a, 758c3f1):
 *
 * - outlet opening hours: profile validation, offer deadlines count them
 * - quality-aware routing: an outlet below QUALITY_ALERT_SCORE drops behind
 * - shop price filter matches the market's price, else the national one
 * - customer ↔ rider delivery chat: who can read, when it can be written
 * - outlet ↔ Peace Nursery support tickets: isolation between outlets
 * - rider app hides the customer's details while the order is being packed
 *
 * Two private pincodes: PIN (outlet A, its team, a COD market) for the order
 * flows, QPIN (outlets X and Y, nothing else) for routing.
 *
 * Everything is created under the pntest_ namespace and removed in afterAll.
 */

import { test, expect, beforeAll, afterAll, describe } from "bun:test";
import { prisma } from "@/lib/prisma";
import { route } from "@/lib/routing";
import { resolveCoverage } from "@/lib/coverage";
import { addBusinessHours, hourLabel } from "@/lib/datetime";
import { BUSINESS_HOURS_IST, DELIVERY_OFFER_HOURS, QUALITY_MIN_DELIVERIES } from "@/lib/constants";
import { callAction, isUnauthorized } from "../harness/action";
import { renderCheck } from "../harness/render";
import { fileIp } from "../harness/net";
import { makeActor, destroyActor, type Actor } from "../harness/session";
import { testId } from "../harness/env";

const IP = fileIp(import.meta.url);
const PIN = "799958";
const QPIN = "799959";
const ORDERS = "lib/actions/outlet-orders.ts";
const SUPPORT = "lib/actions/support.ts";
const CHAT = "lib/actions/delivery-chat.ts";
const ADDRESS_LINE = `${testId("addr")} Lane`;
const PHONE = "9876500058";

let owner: Actor;
let staff: Actor;
let rider: Actor;
let rider2: Actor;
let ownerB: Actor;
let customer: Actor;
let stranger: Actor;
let support: Actor;
let admin: Actor;

const outletIds: string[] = [];
const productIds: string[] = [];
const ruleIds: string[] = [];
let A = { id: "", slug: "" };
let B = { id: "", slug: "" };
let X = { id: "", slug: "" };
let Y = { id: "", slug: "" };
let marketId = "";
let variantId = "";
let addressId = "";

const as = (actor: Actor) => ({ cookie: actor.cookie, ip: IP });
const ok = (r: { error: unknown; raw: string }) => expect(r.error, r.raw.slice(0, 300)).toBeNull();
const errorOf = (r: { error: { message?: string } | null }) => r.error?.message ?? "";

async function makeOutlet(label: string, pin: string, type: "OWN" | "PARTNER" = "OWN") {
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
      pincode: pin,
      serviceAreas: {
        create: { name: "Test area", mode: "PINCODES", pincodes: [pin], etaDaysMin: 1, etaDaysMax: 2 },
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
      actions: { type: "SET_DELIVERY_FEE", value: 40 },
      priority: 100,
      scopes: { create: [{ scopeType: "OUTLET", scopeId: outlet.id }] },
    },
  });
  ruleIds.push(rule.id);
  return outlet;
}

async function makeVariant(label: string, price: number, stock: Array<{ outletId: string; available: number }>) {
  const slug = testId(label).toLowerCase();
  const product = await prisma.product.create({
    data: {
      name: slug,
      slug,
      status: "PUBLISHED",
      kind: "PLATFORM",
      variants: { create: { name: "M", sku: slug.toUpperCase(), price } },
    },
    include: { variants: true },
  });
  productIds.push(product.id);
  const id = product.variants[0].id;
  for (const s of stock) await prisma.inventory.create({ data: { variantId: id, outletId: s.outletId, available: s.available } });
  return { productId: product.id, variantId: id };
}

async function join(actor: Actor, outletId: string, roleSlug: string) {
  const role = await prisma.role.findUniqueOrThrow({ where: { slug: roleSlug } });
  await prisma.membership.create({ data: { userId: actor.userId, roleId: role.id, outletId } });
}

/** Places one plant cash-on-delivery from outlet A; returns its delivery. */
async function placeCod() {
  const cart = await prisma.cart.upsert({
    where: { userId: customer.userId },
    create: { userId: customer.userId },
    update: {},
  });
  await prisma.cartItem.deleteMany({ where: { cartId: cart.id } });
  await prisma.cartItem.create({ data: { cartId: cart.id, variantId, quantity: 1 } });
  const placed = await callAction("lib/actions/payments.ts", "initiatePayment", [{ addressId, paymentMethod: "COD" }], as(customer));
  ok(placed);
  expect((placed.value as { error?: string }).error).toBeUndefined();
  const order = await prisma.order.findFirstOrThrow({
    where: { userId: customer.userId },
    orderBy: { createdAt: "desc" },
    include: { deliveries: true },
  });
  return order.deliveries[0];
}

/** Accept and pack, with the rider chosen while it's still being packed. */
async function packedWithRider() {
  const d = await placeCod();
  ok(await callAction(ORDERS, "acceptOutletDelivery", [A.slug, d.id], as(owner)));
  ok(await callAction(ORDERS, "advanceOutletDelivery", [A.slug, { deliveryId: d.id, to: "PREPARING" }], as(staff)));
  ok(await callAction(ORDERS, "assignOutletRider", [A.slug, { deliveryId: d.id, riderId: rider.userId }], as(staff)));
  return d.id;
}

const markReady = async (deliveryId: string) =>
  ok(await callAction(ORDERS, "advanceOutletDelivery", [A.slug, { deliveryId, to: "READY" }], as(staff)));

beforeAll(async () => {
  [owner, staff, rider, rider2, ownerB, customer, stranger, support, admin] = await Promise.all([
    makeActor("recowner"),
    makeActor("recstaff"),
    makeActor("recrider"),
    makeActor("recrider2"),
    makeActor("recownerb"),
    makeActor("reccustomer"),
    makeActor("recstranger"),
    makeActor("recsupport", "CUSTOMER_SUPPORT"),
    makeActor("recadmin", "SUPER_ADMIN"),
  ]);

  const marketName = testId("rec-market").toLowerCase();
  marketId = (
    await prisma.market.create({ data: { name: marketName, slug: marketName, pincodes: [PIN], codEnabled: true } })
  ).id;

  A = await makeOutlet("rec-a", PIN);
  B = await makeOutlet("rec-b", PIN, "PARTNER");
  X = await makeOutlet("rec-x", QPIN);
  Y = await makeOutlet("rec-y", QPIN);
  // B delivers nowhere the customer is: it only exists for support isolation.
  await prisma.serviceArea.deleteMany({ where: { outletId: B.id } });

  await join(owner, A.id, "OUTLET_OWNER");
  await join(staff, A.id, "OUTLET_STAFF");
  await join(rider, A.id, "RIDER");
  await join(rider2, A.id, "RIDER");
  await join(ownerB, B.id, "OUTLET_OWNER");

  variantId = (await makeVariant("rec-plant", 300, [{ outletId: A.id, available: 50 }])).variantId;

  addressId = (
    await prisma.address.create({
      data: {
        userId: customer.userId,
        name: "Recent Customer",
        phone: PHONE,
        addressLine1: ADDRESS_LINE,
        city: "Testpur",
        state: "Jharkhand",
        pincode: PIN,
        isDefault: true,
      },
    })
  ).id;

  // Compile the pages whose actions this tier calls.
  await renderCheck(`/outlet/${A.slug}/orders`, as(owner));
  await renderCheck(`/outlet/${A.slug}/profile`, as(owner));
  await renderCheck(`/outlet/${A.slug}/support`, as(owner));
  await renderCheck("/rider", as(rider));
  await renderCheck("/checkout", as(customer));
  await renderCheck("/admin/support", as(support));
  // Compiles lib/actions/products.ts into the action manifest (getProducts).
  await renderCheck("/admin/products", as(admin));
}, 180_000);

afterAll(async () => {
  // The customer first: their orders carry the deliveries the outlets are referenced by.
  for (const a of [customer, owner, staff, rider, rider2, ownerB, stranger, support, admin]) if (a) await destroyActor(a);
  await prisma.commerceRule.deleteMany({ where: { id: { in: ruleIds } } });
  await prisma.product.deleteMany({ where: { id: { in: productIds } } });
  await prisma.outlet.deleteMany({ where: { id: { in: outletIds } } });
  if (marketId) await prisma.market.delete({ where: { id: marketId } });
}, 60_000);

// ─── Opening hours ──────────────────────────────

describe("outlet opening hours", () => {
  test("hourLabel reads a 24h hour the way a shop sign does", () => {
    expect([0, 9, 12, 19, 24].map(hourLabel)).toEqual(["12 AM", "9 AM", "12 PM", "7 PM", "12 AM"]);
  });

  test("addBusinessHours skips closed time and carries into the next day (IST)", () => {
    // 18:00 IST = 12:30 UTC. Open 9–19: one hour today, one tomorrow → 10:00 IST next day.
    const at = new Date("2026-11-16T12:30:00Z");
    expect(addBusinessHours(at, 2, 9, 19).toISOString()).toBe("2026-11-17T04:30:00.000Z");
    // Before opening: starts at the open hour.
    expect(addBusinessHours(new Date("2026-11-16T00:30:00Z"), 2, 9, 19).toISOString()).toBe("2026-11-16T05:30:00.000Z");
    // Open all day: plain hours.
    expect(addBusinessHours(at, 2, 0, 24).toISOString()).toBe("2026-11-16T14:30:00.000Z");
  });

  const profile = (openHour: number, closeHour: number) => ({ name: "Rec Outlet A", openHour, closeHour, prepDays: 0 });

  test("the profile refuses a window under two hours or out of range", async () => {
    for (const [o, c] of [[10, 11], [12, 12], [0, 25], [-1, 5]]) {
      const r = await callAction("lib/actions/outlet.ts", "updateOutletProfile", [A.slug, profile(o, c)], as(owner));
      expect(r.error, `${o}-${c} accepted`).not.toBeNull();
    }
    const outlet = await prisma.outlet.findUniqueOrThrow({ where: { id: A.id }, select: { openHour: true, closeHour: true } });
    expect([outlet.openHour, outlet.closeHour]).toEqual([BUSINESS_HOURS_IST.open, BUSINESS_HOURS_IST.close]);
  });

  test("staff can't change the hours; the owner can", async () => {
    const r = await callAction("lib/actions/outlet.ts", "updateOutletProfile", [A.slug, profile(8, 20)], as(staff));
    expect(isUnauthorized(r)).toBe(true);
  });

  test("a new offer's deadline counts the outlet's own hours, not the default", async () => {
    // A window that is closed right now, so the deadline must jump to it.
    const istHour = new Date(Date.now() + 5.5 * 3600_000).getUTCHours();
    const [open, close] = istHour >= 12 ? [1, 5] : [14, 20];
    ok(await callAction("lib/actions/outlet.ts", "updateOutletProfile", [A.slug, profile(open, close)], as(owner)));

    const t0 = new Date();
    const d = await placeCod();
    const t1 = new Date();
    expect(d.status).toBe("OFFERED");
    const due = d.offerExpiresAt!.getTime();
    expect(due).toBeGreaterThanOrEqual(addBusinessHours(t0, DELIVERY_OFFER_HOURS, open, close).getTime() - 1000);
    expect(due).toBeLessThanOrEqual(addBusinessHours(t1, DELIVERY_OFFER_HOURS, open, close).getTime() + 1000);
    const fallback = addBusinessHours(t0, DELIVERY_OFFER_HOURS, BUSINESS_HOURS_IST.open, BUSINESS_HOURS_IST.close);
    expect(Math.abs(due - fallback.getTime())).toBeGreaterThan(30 * 60_000);

    // Back to the default so the order flows below don't depend on the clock.
    ok(await callAction("lib/actions/outlet.ts", "updateOutletProfile", [A.slug, profile(0, 24)], as(owner)));
  }, 60_000);
});

// ─── Quality-aware routing ──────────────────────

describe("routing demotes a low-quality outlet", () => {
  const line = (id: string) => ({
    variantId: id,
    quantity: 1,
    isBundle: false,
    unitPrice: 30_000,
    productName: id,
    product: { kind: "PLATFORM" as const, ownerOutletId: null, deliveryRestriction: "NONE" },
  });
  let both = "";
  let onlyX = "";
  let preferred = "";
  let other = "";

  beforeAll(async () => {
    both = (await makeVariant("rec-both", 300, [{ outletId: X.id, available: 5 }, { outletId: Y.id, available: 5 }])).variantId;
    onlyX = (await makeVariant("rec-onlyx", 300, [{ outletId: X.id, available: 5 }])).variantId;
  });

  test("with no scores, the coverage order decides", async () => {
    const plan = await route([line(both)], await resolveCoverage(QPIN));
    expect(plan.unavailable).toEqual([]);
    expect(plan.groups).toHaveLength(1);
    preferred = plan.groups[0].outlet.id;
    other = preferred === X.id ? Y.id : X.id;
  });

  test("below the alert score, the healthy outlet wins; it's still used when it alone has stock", async () => {
    // QUALITY_MIN_DELIVERIES delivered, one upheld at fault → 0.9, below 0.95.
    const order = await prisma.order.create({
      data: { orderNumber: testId("qorder"), userId: customer.userId, status: "DELIVERED", subtotal: 0, total: 0 },
    });
    const deliveries = await Promise.all(
      Array.from({ length: QUALITY_MIN_DELIVERIES }, () =>
        prisma.delivery.create({
          data: { orderId: order.id, outletId: preferred, mode: "LOCAL", status: "DELIVERED", etaDaysMin: 1, etaDaysMax: 1, deliveredAt: new Date() },
        })
      )
    );
    await prisma.returnRequest.create({
      data: {
        orderId: order.id,
        deliveryId: deliveries[0].id,
        type: "QUALITY",
        reason: "Dead on arrival",
        status: "COMPLETED",
        resolution: "REFUND",
        outletAtFault: true,
        resolvedAt: new Date(),
      },
    });

    const demoted = await route([line(both)], await resolveCoverage(QPIN));
    expect(demoted.groups.map((g) => g.outlet.id)).toEqual([other]);

    // Only the weak outlet stocks it: still sold, not dropped.
    const weakOnly = await route([line(onlyX)], await resolveCoverage(QPIN));
    expect(weakOnly.unavailable).toEqual([]);
    expect(weakOnly.groups.map((g) => g.outlet.id)).toEqual([X.id]);

    // A rejected complaint doesn't count against the outlet.
    await prisma.returnRequest.updateMany({ where: { orderId: order.id }, data: { resolution: "REJECT" } });
    const restored = await route([line(both)], await resolveCoverage(QPIN));
    expect(restored.groups.map((g) => g.outlet.id)).toEqual([preferred]);
  });
});

// ─── Shop price filter ──────────────────────────

describe("shop price filter uses the visitor's market price", () => {
  let cheapInMarket = "";
  let plain = "";
  // getProducts is server-only (lib/products.ts) since it stopped being a
  // public action, so it is called in-process rather than over HTTP.
  const find = async (filter: { minPrice?: number; maxPrice?: number; marketId?: string | null }) => {
    const { getProducts } = await import("@/lib/products");
    const r = await getProducts({ ...filter, available: { productId: { in: [cheapInMarket, plain] } }, limit: 10 });
    return r.data.map((p) => p.id).sort();
  };

  beforeAll(async () => {
    // National ₹500, ₹150 in this market.
    const a = await makeVariant("rec-priced", 500, []);
    cheapInMarket = a.productId;
    await prisma.marketPrice.create({ data: { variantId: a.variantId, marketId, price: 150 } });
    // National ₹300, no market row.
    plain = (await makeVariant("rec-plain", 300, [])).productId;
  });

  test("inside the market, a band matches the market price, else the national price", async () => {
    expect(await find({ maxPrice: 200, marketId })).toEqual([cheapInMarket]);
    expect(await find({ minPrice: 250, maxPrice: 600, marketId })).toEqual([plain]);
  });

  test("without a market, only national prices count", async () => {
    expect(await find({ maxPrice: 200 })).toEqual([]);
    expect(await find({ minPrice: 250, maxPrice: 600 })).toEqual([cheapInMarket, plain].sort());
  });

  test("an expired market price falls back to the national one", async () => {
    await prisma.marketPrice.updateMany({ where: { marketId }, data: { effectiveTo: new Date(Date.now() - 60_000) } });
    expect(await find({ maxPrice: 200, marketId })).toEqual([]);
    expect(await find({ minPrice: 450, maxPrice: 600, marketId })).toEqual([cheapInMarket]);
  });
});

// ─── Rider privacy and delivery chat ────────────

describe("rider app and delivery chat", () => {
  let deliveryId = "";

  test("while packing, the rider sees the order but not the customer's address or phone", async () => {
    deliveryId = await packedWithRider();
    const orderNumber = (await prisma.order.findFirstOrThrow({ where: { deliveries: { some: { id: deliveryId } } } })).orderNumber;
    // Today lists it, and its own page opens; neither shows where or who.
    for (const path of ["/rider", `/rider/deliveries/${deliveryId}`]) {
      const page = await renderCheck(path, as(rider));
      expect(page.kind, path).toBe("ok");
      expect(page.html).toContain(orderNumber);
      expect(page.html, path).not.toContain(ADDRESS_LINE);
      expect(page.html, path).not.toContain(PHONE);
    }
  }, 60_000);

  test("while packing, the chat is read-only for both sides", async () => {
    const view = await callAction(CHAT, "getDeliveryChat", [deliveryId], as(customer));
    ok(view);
    expect((view.value as { canWrite: boolean }).canWrite).toBe(false);
    const send = await callAction(CHAT, "sendDeliveryMessage", [deliveryId, "hello?"], as(customer));
    expect(errorOf(send)).toContain("read-only");
  });

  test("once ready, the rider sees the address and phone", async () => {
    await markReady(deliveryId);
    const page = await renderCheck(`/rider/deliveries/${deliveryId}`, as(rider));
    expect(page.kind).toBe("ok");
    expect(page.visible).toContain(ADDRESS_LINE);
    expect(page.visible).toContain(PHONE);
  }, 60_000);

  test("customer and rider talk; unread counts and read marks follow", async () => {
    ok(await callAction(CHAT, "sendDeliveryMessage", [deliveryId, "Gate is on the left"], as(customer)));

    const unread = await callAction(CHAT, "getDeliveryChatUnread", [[deliveryId]], as(rider));
    ok(unread);
    expect(unread.value).toEqual({ [deliveryId]: 1 });

    const riderView = await callAction(CHAT, "getDeliveryChat", [deliveryId], as(rider));
    ok(riderView);
    const rv = riderView.value as { canWrite: boolean; messages: Array<{ body: string; mine: boolean; fromRider: boolean }> };
    expect(rv.canWrite).toBe(true);
    expect(rv.messages.map((m) => [m.body, m.mine, m.fromRider])).toEqual([["Gate is on the left", false, false]]);

    const after = await callAction(CHAT, "getDeliveryChatUnread", [[deliveryId]], as(rider));
    expect(after.value).toEqual({});

    ok(await callAction(CHAT, "sendDeliveryMessage", [deliveryId, "Coming in 10"], as(rider)));
    const custView = await callAction(CHAT, "getDeliveryChat", [deliveryId], as(customer));
    const cv = custView.value as { messages: Array<{ body: string; mine: boolean }> };
    expect(cv.messages.map((m) => [m.body, m.mine])).toEqual([
      ["Gate is on the left", true],
      ["Coming in 10", false],
    ]);
  });

  test("nobody else reads it: a stranger, an unassigned rider, outlet staff", async () => {
    for (const actor of [stranger, rider2, staff]) {
      const r = await callAction(CHAT, "getDeliveryChat", [deliveryId], as(actor));
      expect(errorOf(r)).toContain("isn't yours");
      const w = await callAction(CHAT, "sendDeliveryMessage", [deliveryId, "hi"], as(actor));
      expect(errorOf(w)).toContain("isn't yours");
      const u = await callAction(CHAT, "getDeliveryChatUnread", [[deliveryId]], as(actor));
      expect(u.value).toEqual({});
    }
    const anon = await callAction(CHAT, "getDeliveryChat", [deliveryId], { ip: IP });
    expect(isUnauthorized(anon)).toBe(true);
  });

  test("a rider removed from the outlet loses the chat", async () => {
    const role = await prisma.role.findUniqueOrThrow({ where: { slug: "RIDER" } });
    await prisma.membership.deleteMany({ where: { userId: rider.userId, outletId: A.id, roleId: role.id } });
    try {
      const r = await callAction(CHAT, "getDeliveryChat", [deliveryId], as(rider));
      expect(errorOf(r)).toContain("isn't yours");
    } finally {
      await join(rider, A.id, "RIDER");
    }
  });

  test("empty and over-long messages are refused", async () => {
    expect(errorOf(await callAction(CHAT, "sendDeliveryMessage", [deliveryId, "   "], as(customer)))).not.toBe("");
    expect(errorOf(await callAction(CHAT, "sendDeliveryMessage", [deliveryId, "x".repeat(501)], as(customer)))).not.toBe("");
    expect(await prisma.deliveryMessage.count({ where: { deliveryId } })).toBe(2);
  });

  test("after delivery the chat stays readable but closed", async () => {
    await prisma.delivery.update({ where: { id: deliveryId }, data: { status: "DELIVERED", deliveredAt: new Date() } });
    const view = await callAction(CHAT, "getDeliveryChat", [deliveryId], as(customer));
    ok(view);
    const v = view.value as { canWrite: boolean; messages: unknown[] };
    expect(v.canWrite).toBe(false);
    expect(v.messages).toHaveLength(2);
    expect(errorOf(await callAction(CHAT, "sendDeliveryMessage", [deliveryId, "thanks"], as(customer)))).toContain("read-only");
  });
});

// ─── Outlet support tickets ─────────────────────

describe("outlet ↔ Peace Nursery support", () => {
  let ticketId = "";

  test("an outlet member opens a ticket; any non-rider member of that outlet reads and answers it", async () => {
    const r = await callAction(SUPPORT, "createOutletTicket", [A.slug, { subject: "Pots arrived cracked", message: "Three of six." }], as(owner));
    ok(r);
    ticketId = r.value as string;

    const list = await callAction(SUPPORT, "getOutletTickets", [A.slug], as(staff));
    ok(list);
    expect((list.value as Array<{ id: string }>).map((t) => t.id)).toContain(ticketId);

    ok(await callAction(SUPPORT, "sendTicketMessage", [{ ticketId, body: "Photos coming." }], as(staff)));
  });

  test("a rider can't use outlet support", async () => {
    expect(isUnauthorized(await callAction(SUPPORT, "getOutletTickets", [A.slug], as(rider)))).toBe(true);
    expect(isUnauthorized(await callAction(SUPPORT, "createOutletTicket", [A.slug, { subject: "x", message: "y" }], as(rider)))).toBe(true);
    expect(errorOf(await callAction(SUPPORT, "sendTicketMessage", [{ ticketId, body: "hi" }], as(rider)))).toContain("not found");
  });

  test("another outlet can't see or answer it", async () => {
    expect(isUnauthorized(await callAction(SUPPORT, "getOutletTickets", [A.slug], as(ownerB)))).toBe(true);
    const viaOwnSlug = await callAction(SUPPORT, "getOutletTicket", [B.slug, ticketId], as(ownerB));
    ok(viaOwnSlug);
    expect(viaOwnSlug.value).toBeNull();
    const own = await callAction(SUPPORT, "getOutletTickets", [B.slug], as(ownerB));
    expect((own.value as Array<{ id: string }>).map((t) => t.id)).not.toContain(ticketId);
    expect(errorOf(await callAction(SUPPORT, "sendTicketMessage", [{ ticketId, body: "hi" }], as(ownerB)))).toContain("not found");
  });

  test("it isn't the owner's personal ticket, and customers can't open it", async () => {
    const mine = await callAction(SUPPORT, "getMyTickets", [], as(owner));
    ok(mine);
    expect((mine.value as Array<{ id: string }>).map((t) => t.id)).not.toContain(ticketId);
    for (const actor of [owner, customer]) {
      const t = await callAction(SUPPORT, "getTicket", [ticketId], as(actor));
      ok(t);
      expect(t.value).toBeNull();
    }
  });

  test("support staff see it in the queue tagged with the outlet, and their reply reaches the outlet", async () => {
    const queue = await callAction(SUPPORT, "getSupportQueue", [], as(support));
    ok(queue);
    const row = (queue.value as { rows: Array<{ id: string; outlet: { name: string } | null }> }).rows.find((t) => t.id === ticketId);
    expect(row?.outlet?.name).toBeTruthy();

    ok(await callAction(SUPPORT, "sendTicketMessage", [{ ticketId, body: "Replacement on the way." }], as(support)));
    const list = await callAction(SUPPORT, "getOutletTickets", [A.slug], as(owner));
    const t = (list.value as Array<{ id: string; messages: unknown[] }>).find((x) => x.id === ticketId);
    expect(t?.messages).toHaveLength(1); // one unread staff reply

    const opened = await callAction(SUPPORT, "getOutletTicket", [A.slug, ticketId], as(owner));
    ok(opened);
    const again = await callAction(SUPPORT, "getOutletTickets", [A.slug], as(owner));
    expect((again.value as Array<{ id: string; messages: unknown[] }>).find((x) => x.id === ticketId)?.messages).toHaveLength(0);
  }, 30_000);
});

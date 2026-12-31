/**
 * The in-shop QR report (lib/qr-report.ts): scans are counted once per phone
 * and size in 30 minutes, sales are read from the bill or order, and a shop
 * only ever sees its own. Two shops under pntest_.
 */

import { test, expect, beforeAll, afterAll, describe } from "bun:test";
import { prisma } from "@/lib/prisma";
import { qrReport } from "@/lib/qr-report";
import { callAction } from "../harness/action";
import { renderCheck } from "../harness/render";
import { fileIp, pnFetch, pnPostJson } from "../harness/net";
import { makeActor, destroyActor, type Actor } from "../harness/session";
import { testId } from "../harness/env";

const IP = fileIp(import.meta.url);
let admin: Actor, stockManager: Actor, owner: Actor, otherOwner: Actor, buyer: Actor;
type Shop = { id: string; slug: string; name: string };
let A: Shop, B: Shop;
const size: Record<"rose" | "fern", { productId: string; variantId: string; name: string }> = {} as never;
const code: Record<string, string> = {};
const as = (a: Actor) => ({ cookie: a.cookie, ip: IP });
const scan = (qr: string, visitor?: string, headers?: Record<string, string>) => pnPostJson("/api/scan", { code: qr }, { ip: IP, cookie: visitor && `pn_shop=${visitor}`, headers });
const phone = (n: number) => String(n).padStart(32, "0");

async function shop(label: string, who: Actor): Promise<Shop> {
  const name = testId(label);
  const o = await prisma.outlet.create({
    data: { name, slug: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"), type: "PARTNER", status: "ACTIVE", addressLine1: "1 Test Row", city: "Testpur", state: "Jharkhand", pincode: "799971" },
    select: { id: true, slug: true, name: true },
  });
  const role = await prisma.role.findUniqueOrThrow({ where: { slug: "OUTLET_OWNER" } });
  await prisma.membership.create({ data: { userId: who.userId, roleId: role.id, outletId: o.id } });
  return o;
}

/** A shop cart that became a counter bill. */
const billed = (o: Shop, visitor: string, line: { variantId: string; name: string }, quantity: number, unitPrice: number, more: object = {}) =>
  prisma.shopCart.create({
    data: {
      visitor, code: testId("c").slice(-12), status: "BILLED", expiresAt: new Date(), outlet: { connect: { id: o.id } },
      sale: { create: { outletId: o.id, paymentMode: "CASH", total: quantity * unitPrice, recordedBy: owner.userId, items: { create: { variantId: line.variantId, name: line.name, quantity, unitPrice } }, ...more } },
    },
  });
/** One paid (or not) online. */
const ordered = async (o: Shop, visitor: string, line: { variantId: string; name: string }, price: number, status: string) => {
  const order = await prisma.order.create({
    data: { orderNumber: testId("QR"), userId: buyer.userId, subtotal: price, total: price, status, deliveries: { create: { outletId: o.id, mode: "PICKUP", status: "ACCEPTED", fee: 0, etaDaysMin: 0, etaDaysMax: 0 } } },
    include: { deliveries: true },
  });
  await prisma.orderItem.create({ data: { orderId: order.id, deliveryId: order.deliveries[0].id, outletId: o.id, variantId: line.variantId, name: line.name, sku: "X", quantity: 1, price, effectivePrice: price, total: price } as never });
  await prisma.shopCart.create({ data: { visitor, code: testId("c").slice(-12), status: "ORDERED", expiresAt: new Date(), outletId: o.id, orderId: order.id } });
  return order;
};

beforeAll(async () => {
  [admin, stockManager, owner, otherOwner, buyer] = await Promise.all([
    makeActor("qradmin", "SUPER_ADMIN"), makeActor("qrstock", "INVENTORY_MANAGER"), makeActor("qrowner"), makeActor("qrother"), makeActor("qrbuyer"),
  ]);
  await prisma.user.update({ where: { id: buyer.userId }, data: { name: "pntest_Meera Buyer", phone: "+919000000089" } });
  A = await shop("qr-a", owner);
  B = await shop("qr-b", otherOwner);
  for (const key of ["rose", "fern"] as const) {
    const name = testId(`qr-${key}`);
    const p = await prisma.product.create({ data: { name, slug: name.toLowerCase(), status: "PUBLISHED", kind: "PLATFORM", variants: { create: { name: "M", sku: name.toUpperCase(), price: 100 } } }, include: { variants: true } });
    size[key] = { productId: p.id, variantId: p.variants[0].id, name };
    for (const o of [A, B]) {
      code[`${key}${o === A ? "A" : "B"}`] = (await prisma.inventory.create({ data: { variantId: p.variants[0].id, outletId: o.id, available: 50, listingStatus: "APPROVED" } })).qrCode;
    }
  }
}, 60_000);

afterAll(async () => {
  const outletId = { in: [A.id, B.id] };
  await prisma.order.deleteMany({ where: { userId: buyer.userId } });
  await prisma.counterSale.deleteMany({ where: { outletId } });
  await prisma.product.deleteMany({ where: { id: { in: Object.values(size).map((s) => s.productId) } } });
  await prisma.outlet.deleteMany({ where: { id: outletId } });
  for (const a of [admin, stockManager, owner, otherOwner, buyer]) if (a) await destroyActor(a);
}, 60_000);

describe("counting scans", () => {
  test("the same phone and size within 30 minutes counts once; another phone, size or half hour counts again", async () => {
    for (const [qr, who] of [["roseA", 1], ["roseA", 1], ["fernA", 1], ["roseA", 2], ["roseB", 1]] as const) expect((await scan(code[qr], phone(who))).status).toBe(204);
    const count = () => prisma.qrEvent.count({ where: { outletId: A.id, kind: "SCAN" } });
    expect(await count()).toBe(3);
    await prisma.qrEvent.updateMany({ where: { outletId: A.id, visitor: phone(2) }, data: { createdAt: new Date(Date.now() - 31 * 60_000) } });
    await scan(code.roseA, phone(2));
    expect(await count()).toBe(4);
  }, 60_000);

  test("a first scan starts the visit its cart then belongs to", async () => {
    const res = await scan(code.fernB);
    const cookie = /pn_shop=([a-f0-9]{32})/.exec(res.headers.get("set-cookie") ?? "")?.[1];
    expect(cookie).toBeDefined();
    expect(res.headers.get("set-cookie")).toMatch(/HttpOnly/i);
    await renderCheck(`/q/${code.fernB}`, { ip: IP });
    const r = await callAction("lib/actions/in-shop.ts", "addToShopCart", [code.fernB, 1], { cookie: `pn_shop=${cookie}`, ip: IP });
    expect(r.error).toBeNull();
    expect((await prisma.qrEvent.findMany({ where: { visitor: cookie }, orderBy: { createdAt: "asc" } })).map((e) => e.kind)).toEqual(["SCAN", "ADD"]);
    expect(await prisma.shopCart.count({ where: { visitor: cookie } })).toBe(1);
  }, 60_000);

  test("nonsense, unknown codes and other websites add nothing", async () => {
    const before = await prisma.qrEvent.count();
    expect((await pnPostJson("/api/scan", { code: 5 }, { ip: IP })).status).toBe(400);
    expect((await scan("ffffffffffff")).status).toBe(204);
    expect((await scan(code.roseA, phone(9), { "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect(await prisma.qrEvent.count({ where: { visitor: phone(9) } })).toBe(0);
    expect(await prisma.qrEvent.count({ where: { outlet: { id: { in: [A.id, B.id] } } } })).toBeLessThanOrEqual(before);
  }, 60_000);
});

describe("the numbers", () => {
  test("sales come from bills and paid orders; voided, unpaid and cancelled ones don't count", async () => {
    await billed(A, phone(1), size.rose, 2, 100, { customerName: "pntest_Ravi", customerPhone: "9000000001" });
    await billed(A, phone(2), size.fern, 1, 50);
    await billed(A, phone(3), size.rose, 9, 100, { voidedAt: new Date() });
    await ordered(A, phone(1), size.fern, 75, "DELIVERED");
    await ordered(A, phone(4), size.fern, 75, "PENDING");
    await ordered(A, phone(5), size.fern, 75, "CANCELLED");
    await billed(B, phone(6), size.rose, 1, 999);
    // Not from a QR: it belongs in Counter sales, not here.
    await prisma.counterSale.create({ data: { outletId: A.id, paymentMode: "CASH", total: 5000, recordedBy: owner.userId } });

    const r = await qrReport({ outletId: A.id });
    expect([r.scans, r.visitors, r.buyers]).toEqual([4, 2, 2]);
    expect([r.revenue, r.units, r.average]).toEqual([325, 4, 325 / 3]);
    expect([r.counter, r.online]).toEqual([{ count: 2, revenue: 250 }, { count: 1, revenue: 75 }]);
    expect(r.rows.map((x) => [x.product, x.scans, x.units, x.revenue])).toEqual([[size.rose.name, 3, 2, 200], [size.fern.name, 1, 2, 125]]);
    // Every split adds back up to the total.
    const sum = (list: number[]) => list.reduce((n, x) => n + x, 0);
    expect(sum(r.salesPerDay.map((d) => d.value))).toBe(r.revenue);
    expect(sum(r.scansPerDay.map((d) => d.value))).toBe(r.scans);
    expect(r.scansPerDay.length).toBe(30);
  }, 60_000);

  test("one product: only its lines and its scans", async () => {
    const r = await qrReport({ outletId: A.id, productId: size.fern.productId });
    expect([r.scans, r.revenue, r.purchases.length]).toEqual([1, 125, 2]);
  });

  test("dates: outside the range is outside, and a silly range still answers", async () => {
    expect((await qrReport({ outletId: A.id, from: "2020-01-01", to: "2020-01-31" })).revenue).toBe(0);
    const long = await qrReport({ outletId: A.id, from: "1900-01-01" });
    expect([long.scansPerDay.length, long.shortened, long.revenue]).toEqual([366, true, 325]);
    for (const q of ["from=2026-99-99&to=2026-88-88", "from=2027-05-01&to=2020-01-01", "product=%00&outlet=x", "page=99999"]) {
      expect((await renderCheck(`/admin/in-shop?${q}`, as(admin))).kind, q).toBe("ok");
    }
  }, 120_000);
});

describe("who sees it", () => {
  test("a shop sees its own report and can't ask for another's", async () => {
    const mine = await renderCheck(`/outlet/${A.slug}/qr-report?outlet=${B.id}`, as(owner));
    expect(mine.kind).toBe("ok");
    expect(mine.visible).toContain("₹325");
    expect(mine.visible).toContain("pntest_Ravi");
    expect(mine.visible).toContain("pntest_Meera Buyer");
    expect(mine.visible).toContain("Walk-in");
    // Paid online: the number was given to Peace Nursery, not to the shop.
    expect(mine.visible).toContain("9000000001");
    expect(mine.visible).not.toContain("9000000089");
    expect(await (await pnFetch(`/api/qr-report?list=purchases&shop=${A.slug}`, as(owner))).text()).not.toContain("9000000089");
    expect(mine.visible).not.toContain("₹999");
    expect((await renderCheck(`/outlet/${B.slug}/qr-report`, as(owner))).kind).not.toBe("ok");

    const csv = await pnFetch(`/api/qr-report?shop=${A.slug}&outlet=${B.id}`, as(owner));
    expect(csv.status).toBe(200);
    const text = await csv.text();
    expect(text).toContain(`${size.rose.name},M,${A.name},3,0,2,200.00`);
    expect(text).not.toContain(B.name);
    for (const [q, who] of [[`shop=${B.slug}`, owner], [`outlet=${A.id}`, owner], ["", buyer]] as const) expect((await pnFetch(`/api/qr-report?${q}`, as(who))).status, q).toBe(403);
    expect((await pnFetch("/api/qr-report", { ip: IP })).status).toBe(403);
  }, 120_000);

  test("the admin sees every shop; someone who can't open customers gets no contact details", async () => {
    const all = await renderCheck(`/admin/in-shop?outlet=${A.id}`, as(admin));
    expect(all.visible).toContain("9000000001");
    expect(all.visible).toContain("9000000089");
    expect(await (await pnFetch(`/api/qr-report?list=purchases&outlet=${A.id}`, as(admin))).text()).toContain("9000000001");

    const page = await renderCheck(`/admin/in-shop?outlet=${A.id}`, as(stockManager));
    expect(page.kind).toBe("ok");
    expect(page.visible).not.toContain("9000000001");
    expect(await (await pnFetch(`/api/qr-report?list=purchases&outlet=${A.id}`, as(stockManager))).text()).not.toContain("9000000001");
  }, 120_000);
});

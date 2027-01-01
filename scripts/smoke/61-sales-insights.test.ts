/**
 * Sales insights (lib/sales-insights.ts): one product sold by two outlets.
 *
 * Fixture orders, all under the pntest_ namespace:
 *   o1 CONFIRMED  S×2 ₹200 at A, L×1 ₹300 at B, another product ₹500 at A;
 *                 ₹100 coupon, ₹40 delivery → total ₹940, goods paid ₹900
 *   o2 DELIVERED  S×1 ₹100 at B, total ₹100
 *   o3 PENDING    S×5 at A                → never placed, not counted
 *   o4 CANCELLED  S×1 at A                → listed, not counted
 *   o5 CONFIRMED  S×1 at A, line dropped  → not a sale
 *
 * Paid value is each line's share of the goods paid: S in o1 is
 * 200/1000 × 900 = ₹180, L is ₹270.
 */

import { test, expect, beforeAll, afterAll, describe } from "bun:test";
import { prisma } from "@/lib/prisma";
import { salesInsights } from "@/lib/sales-insights";
import { salesBetween, topProducts } from "@/lib/reports";
import { renderCheck, explain } from "../harness/render";
import { callAction } from "../harness/action";
import { fileIp } from "../harness/net";
import { makeActor, destroyActor, type Actor } from "../harness/session";
import { testId } from "../harness/env";

const IP = fileIp(import.meta.url);
let admin: Actor;
let owner: Actor;
let customer: Actor;
const outletIds: string[] = [];
const productIds: string[] = [];
let productId = "";
let A = { id: "", slug: "" };
let B = { id: "", slug: "" };

async function outlet(label: string, type: string) {
  const name = testId(label);
  const o = await prisma.outlet.create({
    data: { name, slug: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"), type, status: "ACTIVE", addressLine1: "1 Test Row", city: "Testpur", state: "Jharkhand", pincode: "799992" },
    select: { id: true, slug: true },
  });
  outletIds.push(o.id);
  return o;
}

async function order(status: string, totals: { total: number; deliveryFee?: number; couponDiscount?: number }, lines: Array<{ variantId: string; qty: number; price: number; outletId: string; cancelled?: boolean }>) {
  const subtotal = lines.reduce((s, l) => s + l.qty * l.price, 0);
  return prisma.order.create({
    data: {
      orderNumber: testId("sales").toUpperCase().slice(0, 60),
      userId: customer.userId,
      status,
      subtotal,
      total: totals.total,
      deliveryFee: totals.deliveryFee ?? 0,
      couponDiscount: totals.couponDiscount ?? 0,
      items: {
        create: lines.map((l) => ({
          variantId: l.variantId,
          name: "pntest line",
          sku: "PNTEST",
          price: l.price,
          effectivePrice: l.price,
          quantity: l.qty,
          total: l.qty * l.price,
          outletId: l.outletId,
          cancelledAt: l.cancelled ? new Date() : null,
        })),
      },
    },
  });
}

beforeAll(async () => {
  [admin, owner, customer] = await Promise.all([makeActor("salesadmin", "SUPER_ADMIN"), makeActor("salesowner"), makeActor("salescustomer")]);
  A = await outlet("sales-a", "PARTNER");
  B = await outlet("sales-b", "OWN");
  const role = await prisma.role.findUniqueOrThrow({ where: { slug: "OUTLET_OWNER" } });
  await prisma.membership.create({ data: { userId: owner.userId, roleId: role.id, outletId: A.id } });

  const slug = testId("sales-fern").toLowerCase();
  const p = await prisma.product.create({
    data: {
      name: slug,
      slug,
      status: "PUBLISHED",
      kind: "OUTLET",
      ownerOutletId: A.id,
      variants: { create: [{ name: "S", sku: `${slug}-S`.toUpperCase(), price: 100 }, { name: "L", sku: `${slug}-L`.toUpperCase(), price: 300 }] },
    },
    include: { variants: true },
  });
  productId = p.id;
  productIds.push(p.id);
  const S = p.variants.find((v) => v.name === "S")!.id;
  const L = p.variants.find((v) => v.name === "L")!.id;
  const otherSlug = testId("sales-pot").toLowerCase();
  const other = await prisma.product.create({
    data: { name: otherSlug, slug: otherSlug, status: "PUBLISHED", variants: { create: { name: "M", sku: otherSlug.toUpperCase(), price: 500 } } },
    include: { variants: true },
  });
  productIds.push(other.id);

  await order("CONFIRMED", { total: 940, deliveryFee: 40, couponDiscount: 100 }, [
    { variantId: S, qty: 2, price: 100, outletId: A.id },
    { variantId: L, qty: 1, price: 300, outletId: B.id },
    { variantId: other.variants[0].id, qty: 1, price: 500, outletId: A.id },
  ]);
  await order("DELIVERED", { total: 100 }, [{ variantId: S, qty: 1, price: 100, outletId: B.id }]);
  await order("PENDING", { total: 500 }, [{ variantId: S, qty: 5, price: 100, outletId: A.id }]);
  await order("CANCELLED", { total: 100 }, [{ variantId: S, qty: 1, price: 100, outletId: A.id, cancelled: true }]);
  await order("CONFIRMED", { total: 100 }, [{ variantId: S, qty: 1, price: 100, outletId: A.id, cancelled: true }]);
}, 60_000);

afterAll(async () => {
  for (const a of [customer, owner, admin]) if (a) await destroyActor(a);
  await prisma.product.deleteMany({ where: { id: { in: productIds } } });
  await prisma.outlet.deleteMany({ where: { id: { in: outletIds } } });
}, 60_000);

describe("product scope", () => {
  test("counts placed, live lines: units and paid value per outlet", async () => {
    const r = await salesInsights({ scope: { productId } });
    expect(r.summary).toMatchObject({ orders: 2, units: 4, paidPaise: 55_000, cancelled: 1 });
    // Mean order total of o1 (₹940) and o2 (₹100).
    expect(r.summary.avgTicketPaise).toBe(52_000);
    const byId = Object.fromEntries(r.byOutlet.map((o) => [o.id, o]));
    expect(byId[A.id]).toMatchObject({ orders: 1, units: 2, paidPaise: 18_000, type: "PARTNER" });
    expect(byId[B.id]).toMatchObject({ orders: 2, units: 2, paidPaise: 37_000, type: "OWN" });
    expect(r.items.rows.map((i) => [i.label, i.units])).toEqual([["S", 3], ["L", 1]]);
    // o1, o2 and the cancelled o4; never the unpaid o3 or the dropped line.
    expect(r.orders.total).toBe(3);
    expect(r.orders.rows.map((o) => o.status).sort()).toEqual(["CANCELLED", "CONFIRMED", "DELIVERED"]);
  });

  test("an outlet restriction sees only that outlet's lines, and its share as the order total", async () => {
    const a = await salesInsights({ scope: { productId }, outletId: A.id });
    expect(a.summary).toMatchObject({ orders: 1, units: 2, paidPaise: 18_000 });
    expect(a.byOutlet.map((o) => o.id)).toEqual([A.id]);
    // A's lines in o1 are ₹700 of ₹1000 → ₹630 of the ₹900 paid; nothing of B's.
    const o1 = a.orders.rows.find((o) => o.status === "CONFIRMED")!;
    expect(o1.orderTotalPaise).toBe(63_000);
    expect(o1.outlets.map((o) => o.id)).toEqual([A.id]);
    expect(a.orders.rows.every((o) => o.outlets.every((x) => x.id === A.id))).toBe(true);

    const b = await salesInsights({ scope: { productId }, outletId: B.id });
    expect(b.summary).toMatchObject({ orders: 2, units: 2, paidPaise: 37_000, cancelled: 0 });
  });
});

describe("pages", () => {
  test("admin product sales tab renders", async () => {
    const r = await renderCheck(`/admin/products/${productId}?tab=sales&range=all`, { cookie: admin.cookie, ip: IP });
    expect(r.kind, explain(r)).toBe("ok");
    expect(r.visible).toContain("By shop");
  }, 120_000);

  test("the outlet's product page shows its own sales, not the other outlet's", async () => {
    const r = await renderCheck(`/outlet/${A.slug}/products/${productId}?range=all`, { cookie: owner.cookie, ip: IP });
    expect(r.kind, explain(r)).toBe("ok");
    expect(r.visible).toContain("Sales");
    expect(r.visible).not.toContain("sales-b");
    expect(r.visible).not.toContain("salescustomer");
  }, 120_000);
});

describe("reports and previews", () => {
  test("a report counts a counter bill in its own window only, and a picked day opens", async () => {
    const at = new Date("2020-03-10T20:00:00Z"); // 11 March, 1:30 am in India
    const variant = await prisma.productVariant.findFirstOrThrow({ where: { productId, name: "S" } });
    const bill = await prisma.counterSale.create({
      data: { outletId: A.id, recordedBy: owner.userId, total: 300, paymentMode: "CASH", createdAt: at, items: { create: { variantId: variant.id, name: "pntest S", quantity: 3, unitPrice: 100 } } },
    });
    try {
      const day = (d: string) => new Date(`${d}T00:00:00+05:30`);
      const on = await salesBetween(day("2020-03-11"), day("2020-03-12"));
      expect(on.counter.map((b) => b.value)).toEqual([300]);
      expect(topProducts(on.sold)).toMatchObject([{ id: productId, units: 3, value: 300 }]);
      expect((await salesBetween(day("2020-03-10"), day("2020-03-11"))).counter).toEqual([]);
    } finally {
      await prisma.counterSale.delete({ where: { id: bill.id } });
    }
    const today = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
    for (const q of [`?day=${today}`, "?days=7&show=views", "?day=not-a-day&days=x&show=y"]) {
      const r = await renderCheck(`/admin/analytics${q}`, { cookie: admin.cookie, ip: IP });
      expect(r.kind, explain(r)).toBe("ok");
    }
  }, 120_000);

  test("previews open for staff and never for a shop or a customer", async () => {
    for (const [kind, id] of [["product", productId], ["outlet", A.id], ["rider", owner.userId]]) {
      const ok = await callAction("lib/actions/staff-search.ts", "peekAdmin", [kind, id], { cookie: admin.cookie, ip: IP });
      expect((ok.value as { facts: unknown[] } | null)?.facts.length, `${kind}: ${JSON.stringify(ok)}`).toBeGreaterThan(2);
      for (const who of [owner, customer]) {
        const no = await callAction("lib/actions/staff-search.ts", "peekAdmin", [kind, id], { cookie: who.cookie, ip: IP });
        expect((no.value as { facts?: unknown } | null | undefined)?.facts).toBeUndefined();
      }
    }
  }, 120_000);
});

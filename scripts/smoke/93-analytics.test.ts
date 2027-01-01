/**
 * The report calculations (lib/order-insights.ts, lib/reports.ts). What must
 * hold: cancelled and unpaid orders never count, a customer's first order is
 * told from a repeat, hours and weekdays are India's, one shop sees only its
 * own, and sales by category add up to what was sold.
 *
 * Everything is created under pntest_ and removed in afterAll.
 */
import { test, expect, beforeAll, afterAll } from "bun:test";
import { prisma } from "@/lib/prisma";
import { busyTimes, monthlySpend, newAndReturning, paymentMix, refundsBetween, riderWeek } from "@/lib/order-insights";
import { outletPerformance } from "@/lib/ops-metrics";
import { salesBetween, salesByCategory } from "@/lib/reports";
import { soldByShop } from "@/lib/shop-sales";
import { istDay } from "@/lib/datetime";
import { formatINR } from "@/lib/commerce/money";
import { makeActor, destroyActor, type Actor } from "../harness/session";
import { testId } from "../harness/env";

let customer: Actor;
let rider: Actor;
let outletId = "";
let productId = "";
let variantId = "";
const DAY = 86_400_000;
// 7:30 pm in India, on a day of its own in the past: 2 pm UTC.
const evening = (back: number) => new Date(Date.parse(`${istDay(Date.now() - back * DAY)}T19:30:00+05:30`));

async function order(at: Date, o: { status: string; method?: string; paid?: string; delivery: string; attempts?: number; total?: number }) {
  const total = o.total ?? 100;
  const number = testId("an").toUpperCase();
  const row = await prisma.order.create({
    data: {
      orderNumber: number,
      userId: customer.userId,
      status: o.status,
      subtotal: total,
      total,
      createdAt: at,
      payments: { create: { amount: total, status: o.paid ?? "CAPTURED", method: o.method } },
    },
  });
  const delivered = o.delivery === "DELIVERED";
  const d = await prisma.delivery.create({
    data: {
      orderId: row.id, outletId, mode: "LOCAL", status: o.delivery, etaDaysMin: 1, etaDaysMax: 2, attempts: o.attempts ?? 0,
      riderId: o.attempts ? rider.userId : null, createdAt: at, acceptedAt: at, deliveredAt: delivered ? new Date(at.getTime() + 2 * 3_600_000) : null,
    },
  });
  await prisma.orderItem.create({
    data: { orderId: row.id, deliveryId: d.id, outletId, variantId, name: "M", sku: "x", price: total, effectivePrice: total, quantity: 1, total },
  });
  return row.id;
}

beforeAll(async () => {
  [customer, rider] = [await makeActor("analytics"), await makeActor("analytics-rider")];
  const slug = testId("an-shop").toLowerCase().replace(/[^a-z0-9]+/g, "-");
  outletId = (
    await prisma.outlet.create({
      data: { name: slug, slug, type: "OWN", status: "ACTIVE", addressLine1: "1 Test Row", city: "Testpur", state: "Jharkhand", pincode: "799957" },
    })
  ).id;
  const product = await prisma.product.create({
    data: { name: slug, slug, status: "DRAFT", kind: "PLATFORM", variants: { create: { name: "M", sku: slug.toUpperCase(), price: 100 } } },
    include: { variants: true },
  });
  [productId, variantId] = [product.id, product.variants[0].id];
  await order(evening(5), { status: "DELIVERED", method: "credit_card", delivery: "DELIVERED", attempts: 1 });
  await order(evening(4), { status: "DELIVERED", method: "debit_card", delivery: "DELIVERED", attempts: 2, total: 150 });
  await order(evening(3), { status: "OUT_FOR_DELIVERY", method: "COD", paid: "PENDING", delivery: "OUT_FOR_DELIVERY", attempts: 1 });
  const gone = await order(evening(2), { status: "CANCELLED", method: "upi", paid: "REFUNDED", delivery: "CANCELLED", total: 900 });
  await order(evening(2), { status: "PENDING", paid: "PENDING", delivery: "AWAITING_PAYMENT", total: 900 });
  await prisma.refund.createMany({
    data: [
      { orderId: gone, amount: 900, reason: "test", status: "PROCESSED", createdAt: evening(2) },
      { orderId: gone, amount: 7, reason: "test", status: "FAILED", createdAt: evening(2) },
    ],
  });
}, 60_000);

afterAll(async () => {
  // Payments, refunds, deliveries and lines go with their order.
  if (customer) await prisma.order.deleteMany({ where: { userId: customer.userId } });
  if (productId) await prisma.product.delete({ where: { id: productId } });
  if (outletId) await prisma.outlet.delete({ where: { id: outletId } });
  for (const a of [customer, rider]) if (a) await destroyActor(a);
  await prisma.$disconnect();
}, 60_000);

const before = async <T>(fn: (since: Date, until: Date) => Promise<T>) => fn(evening(6), new Date());

test("busy times: India hours, one shop, live orders only", async () => {
  const mine = await busyTimes(outletId);
  expect(mine.total).toBe(3);
  expect(mine.hours[19].value).toBe(3);
  expect(mine.weekdays.reduce((n, d) => n + d.value, 0)).toBe(3);
  const weekday = evening(5).toLocaleDateString("en-GB", { weekday: "short", timeZone: "Asia/Kolkata" });
  expect(mine.weekdays.find((d) => d.date === weekday)!.value).toBe(1);
  expect((await busyTimes(null)).total).toBeGreaterThanOrEqual(3);
});

test("how people paid: cards are one row, cash counts before it's collected, cancelled doesn't", async () => {
  // A minute around each order, so nobody else's orders are in it.
  const at = (back: number) => paymentMix(evening(back), new Date(evening(back).getTime() + 1));
  expect(await at(5)).toEqual([{ label: "Card", orders: 1, value: 100 }]);
  expect(await at(3)).toEqual([{ label: "Cash on delivery", orders: 1, value: 100 }]);
  expect(await at(2)).toEqual([]);
  const card = (await before(paymentMix)).find((p) => p.label === "Card")!;
  expect(card.orders).toBeGreaterThanOrEqual(2);
});

test("first orders and repeats split the total", async () => {
  const at = (back: number) => newAndReturning(evening(back), new Date(evening(back).getTime() + 1));
  expect(await at(5)).toMatchObject({ people: 1, back: 0, days: [{ orders: 1, first: 1 }] });
  expect(await at(4)).toMatchObject({ people: 1, back: 1, days: [{ orders: 1, first: 0 }] });
  expect(await at(2)).toEqual({ people: 0, back: 0, days: [] });
});

test("refunds: only money that went back, failures counted apart", async () => {
  const r = await refundsBetween(evening(2), new Date(evening(2).getTime() + 1));
  expect(r.paid.map((p) => p.value)).toEqual([900]);
  expect(r.failed).toBe(1);
});

test("a customer's months add up to what they spent", async () => {
  const months = await monthlySpend(customer.userId);
  expect(months).toHaveLength(12);
  expect(months.at(-1)!.date).toBe(istDay().slice(0, 7));
  expect(months.reduce((n, m) => n + m.value, 0)).toBe(350);
});

test("a delivery still out hasn't failed; a second try means one failure", async () => {
  const shop = (await outletPerformance(30)).find((r) => r.id === outletId)!;
  expect(shop.failed).toBe(1);
  expect(shop.medianDeliverHours).toBeCloseTo(2);
  expect(await riderWeek(rider.userId)).toMatchObject({ delivered: 2, failed: 0, firstTryRate: 50 });
});

test("sales by category and by shop add up to everything sold", async () => {
  const [since, until] = [evening(6), new Date()];
  const sum = (rows: Array<{ value: number }>) => rows.reduce((n, r) => n + r.value, 0);
  const all = await salesBetween(since, until);
  expect(sum(salesByCategory(all.sold))).toBeCloseTo(sum(all.sold));
  expect(sum(await soldByShop(since, until))).toBeCloseTo(sum([...all.online, ...all.counter]));
  const mine = await salesBetween(since, until, outletId);
  expect(sum(mine.sold)).toBe(250);
  expect(salesByCategory(mine.sold)).toEqual([{ id: null, name: "No category", units: 2, value: 250 }]);
});

test("rupees show both paise digits or none", () => {
  expect(formatINR(1_520_520)).toBe("₹15,205.20");
  expect(formatINR(12_000)).toBe("₹120");
});

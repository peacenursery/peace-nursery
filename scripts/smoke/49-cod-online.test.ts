/**
 * Cash on delivery paid online at the door (lib/deliveries.ts: createCodQr,
 * codOnlineStatus, createCodPaymentLink, completeDelivery):
 *
 * - the QR is fixed to exactly what's due, and reused while its order is open
 * - only one online way is open at a time (QR cancels the link, link closes the QR)
 * - "paid" means Cashfree reports the order PAID for at least the amount due
 * - a delivery can't be completed "online" before the money is in, nor as
 *   "cash" after it is (the money would be counted twice)
 * - a paid QR completes the delivery as a UPI collection, already deposited,
 *   remembering the Cashfree order a refund would go against
 *
 * In-process with a fake Cashfree (only the calls lib/deliveries makes; the
 * dev keys can't reach Cashfree) and Next's cache calls stubbed, against a
 * small COD order of our own at an own outlet. No HTTP server needed.
 */

import { test, expect, mock, describe, beforeAll, afterAll } from "bun:test";

type FakeOrder = { order_id: string; order_amount: number; order_status: string; payment_session_id: string };
const fake = {
  orders: new Map<string, FakeOrder>(),
  terminated: [] as string[],
  cancelled: [] as string[],
  /** What the QR's order has received, by the time it's asked. */
  paidRupees: 0,
};

const real = await import("@/lib/cashfree");
mock.module("@/lib/cashfree", () => ({
  ...real,
  createCashfreeOrder: async (input: { orderId: string; amountPaise: number }) => {
    const order = { order_id: input.orderId, order_amount: input.amountPaise / 100, order_status: "ACTIVE", payment_session_id: `session_${fake.orders.size + 1}` };
    fake.orders.set(input.orderId, order);
    return order;
  },
  getCashfreeOrder: async (id: string) => {
    const o = fake.orders.get(id)!;
    return { ...o, order_status: fake.terminated.includes(id) ? "TERMINATED" : o.order_status };
  },
  terminateCashfreeOrder: async (id: string) => {
    fake.terminated.push(id);
    return { ...fake.orders.get(id)!, order_status: "TERMINATED" };
  },
  cashfreeUpiQr: async (session: string) => `data:image/png;base64,${session}`,
  cashfreeOrderPaid: async (id: string, due: number) => {
    const o = fake.orders.get(id);
    const paid = !!o && Math.round(fake.paidRupees * 100) >= due;
    return paid
      ? { paid: true, order: o, payment: { cf_payment_id: "cf_pay_qr", payment_status: "SUCCESS", payment_amount: fake.paidRupees } }
      : { paid: false, order: o };
  },
  getCashfreeLink: async (id: string) => ({
    link_id: id,
    link_url: "https://payments.cashfree.test/links/1",
    link_status: fake.cancelled.includes(id) ? "CANCELLED" : "ACTIVE",
    link_amount: 500,
    link_amount_paid: 0,
  }),
  cancelCashfreeLink: async (id: string) => {
    fake.cancelled.push(id);
    return { link_id: id, link_status: "CANCELLED" };
  },
  createCashfreeLink: async () => {
    throw new Error("link create should not be reached in this test");
  },
}));
// revalidatePath/updateTag need a Next request; there is none in-process.
mock.module("next/cache", () => ({
  revalidatePath: () => {},
  revalidateTag: () => {},
  updateTag: () => {},
  unstable_cache: <T,>(fn: T) => fn,
}));

const { createCodQr, codOnlineStatus, createCodPaymentLink, completeDelivery } = await import("@/lib/deliveries");
const { prisma } = await import("@/lib/prisma");
const { makeActor, destroyActor } = await import("../harness/session");
const { testId } = await import("../harness/env");

const DUE = 50_000; // ₹500 in paise
const PROOF = { photo: "proofs/test-door.jpg", note: "Left with family or security" };

let rider: Awaited<ReturnType<typeof makeActor>>;
let customer: Awaited<ReturnType<typeof makeActor>>;
let orderId: string;
let deliveryId: string;

beforeAll(async () => {
  [rider, customer] = await Promise.all([makeActor("cod-rider"), makeActor("cod-customer")]);
  const outlet = await prisma.outlet.findFirstOrThrow({ where: { type: "OWN" }, select: { id: true } });
  const order = await prisma.order.create({
    data: {
      orderNumber: testId("cod"),
      userId: customer.userId,
      subtotal: 500,
      total: 500,
      status: "CONFIRMED",
      payments: { create: { amount: 500, currency: "INR", status: "PENDING", method: "COD" } },
    },
    select: { id: true },
  });
  orderId = order.id;
  const delivery = await prisma.delivery.create({
    data: {
      orderId,
      outletId: outlet.id,
      mode: "LOCAL",
      status: "OUT_FOR_DELIVERY",
      riderId: rider.userId,
      etaDaysMin: 1,
      etaDaysMax: 2,
      codLinkId: "cod_link_test_1",
      codLinkUrl: "https://payments.cashfree.test/links/1",
    },
    select: { id: true },
  });
  deliveryId = delivery.id;
}, 60_000);

afterAll(async () => {
  await prisma.cashCollection.deleteMany({ where: { deliveryId } });
  await prisma.delivery.deleteMany({ where: { orderId } });
  await prisma.payment.deleteMany({ where: { orderId } });
  await prisma.orderStatusEvent.deleteMany({ where: { orderId } });
  await prisma.notification.deleteMany({ where: { userId: customer.userId } });
  await prisma.order.deleteMany({ where: { id: orderId } });
  await Promise.all([rider, customer].map((a) => destroyActor(a)));
});

describe("COD paid online at the door", () => {
  test("the QR is for exactly the amount due, and cancels the open payment link", async () => {
    const qr = await createCodQr(deliveryId, rider.userId);
    expect(qr).toEqual({ image: "data:image/png;base64,session_1", amountPaise: DUE, paid: false });
    const [order] = [...fake.orders.values()];
    expect(order.order_amount).toBe(DUE / 100);
    expect(order.order_id.startsWith(`cod_${deliveryId}_`)).toBe(true);
    expect(fake.cancelled).toContain("cod_link_test_1");

    // Shown again while open: the same QR, not a second one to pay.
    await createCodQr(deliveryId, rider.userId);
    expect(fake.orders.size).toBe(1);
  });

  test("another rider can't make or read it", async () => {
    await expect(createCodQr(deliveryId, customer.userId)).rejects.toThrow("isn't with you");
    await expect(codOnlineStatus(deliveryId, customer.userId)).rejects.toThrow("isn't with you");
  });

  test("delivered 'online' is refused until the money is in", async () => {
    await expect(completeDelivery({ deliveryId, riderId: rider.userId, proof: PROOF, cod: "UPI" })).rejects.toThrow(
      "hasn't come through"
    );
    expect(await codOnlineStatus(deliveryId, rider.userId)).toEqual({ paid: false });
  });

  test("a short payment doesn't count; the full amount does", async () => {
    fake.paidRupees = (DUE - 100) / 100;
    expect(await codOnlineStatus(deliveryId, rider.userId)).toEqual({ paid: false });

    fake.paidRupees = DUE / 100;
    expect(await codOnlineStatus(deliveryId, rider.userId)).toEqual({ paid: true });
  });

  test("once paid by QR, no payment link can go out", async () => {
    await expect(createCodPaymentLink(deliveryId, rider.userId)).rejects.toThrow("Already paid by QR");
  });

  test("once paid online, it can't be marked as cash too", async () => {
    await expect(completeDelivery({ deliveryId, riderId: rider.userId, proof: PROOF, cod: "CASH" })).rejects.toThrow(
      "already paid online"
    );
    expect(await prisma.cashCollection.count({ where: { deliveryId } })).toBe(0);
  });

  test("a paid QR completes it as a UPI collection, already deposited", async () => {
    await completeDelivery({ deliveryId, riderId: rider.userId, proof: PROOF, cod: "UPI" });
    const delivery = await prisma.delivery.findUniqueOrThrow({ where: { id: deliveryId }, select: { status: true } });
    expect(delivery.status).toBe("DELIVERED");
    const cash = await prisma.cashCollection.findUniqueOrThrow({ where: { deliveryId } });
    expect(cash.mode).toBe("UPI");
    // The QR's own Cashfree order: what a refund of this money goes against.
    expect(cash.gatewayOrderId).toBe([...fake.orders.keys()][0]);
    expect(Number(cash.amount)).toBe(500);
    expect(cash.depositedAt).not.toBeNull();
    expect(cash.confirmedBy).toBe("cashfree");
  });
});

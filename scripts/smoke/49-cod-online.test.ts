/**
 * Cash on delivery paid online at the door (lib/deliveries.ts: createCodQr,
 * codOnlineStatus, createCodPaymentLink, completeDelivery):
 *
 * - the QR is single-use and fixed to exactly what's due, and reused while open
 * - only one online way is open at a time (QR cancels the link, link closes the QR)
 * - "paid" means Razorpay holds a captured payment for at least the amount due
 * - a delivery can't be completed "online" before the money is in, nor as
 *   "cash" after it is (the money would be counted twice)
 * - a paid QR completes the delivery as a UPI collection, already deposited
 *
 * In-process with a fake Razorpay (only qrCode and paymentLink are faked; the
 * dev keys can't reach Razorpay) and Next's cache calls stubbed, against a
 * small COD order of our own at an own outlet. No HTTP server needed.
 */

import { test, expect, mock, describe, beforeAll, afterAll } from "bun:test";

type FakePayment = { id: string; status: string; amount: number };
const fake = {
  created: [] as Array<Record<string, unknown>>,
  closed: [] as string[],
  cancelled: [] as string[],
  qrPayments: [] as FakePayment[],
};

const qrCode = {
  create: async (p: { payment_amount: number }) => {
    fake.created.push(p);
    const n = fake.created.length;
    return { id: `qr_test_${n}`, image_url: `https://rzp.test/qr_${n}.png`, status: "active", payment_amount: p.payment_amount };
  },
  fetch: async (id: string) => ({
    id,
    status: fake.closed.includes(id) ? "closed" : "active",
    payment_amount: fake.created.at(-1)?.payment_amount,
  }),
  close: async (id: string) => {
    fake.closed.push(id);
    return { id, status: "closed" };
  },
  fetchAllPayments: async () => ({ items: fake.qrPayments, count: fake.qrPayments.length }),
};
const paymentLink = {
  fetch: async (id: string) => ({ id, status: fake.cancelled.includes(id) ? "cancelled" : "created", amount_paid: 0, payments: null }),
  cancel: async (id: string) => {
    fake.cancelled.push(id);
    return { id, status: "cancelled" };
  },
  create: async () => {
    throw new Error("link create should not be reached in this test");
  },
};

const real = await import("@/lib/razorpay");
mock.module("@/lib/razorpay", () => ({
  ...real,
  razorpay: new Proxy(real.razorpay, {
    get: (target, key) => (key === "qrCode" ? qrCode : key === "paymentLink" ? paymentLink : Reflect.get(target, key)),
  }),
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
      codLinkId: "plink_test_1",
      codLinkUrl: "https://rzp.test/l/1",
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
  test("the QR is single-use, fixed to the amount due, and cancels the open payment link", async () => {
    const qr = await createCodQr(deliveryId, rider.userId);
    expect(qr).toEqual({ image: "https://rzp.test/qr_1.png", amountPaise: DUE, paid: false });
    expect(fake.created[0]).toMatchObject({ type: "upi_qr", usage: "single_use", fixed_amount: true, payment_amount: DUE });
    expect(fake.cancelled).toContain("plink_test_1");

    // Shown again while open: the same QR, not a second one to pay.
    await createCodQr(deliveryId, rider.userId);
    expect(fake.created).toHaveLength(1);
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

  test("a short or failed payment doesn't count; the full captured amount does", async () => {
    fake.qrPayments.push({ id: "pay_short", status: "captured", amount: DUE - 100 });
    fake.qrPayments.push({ id: "pay_failed", status: "failed", amount: DUE });
    expect(await codOnlineStatus(deliveryId, rider.userId)).toEqual({ paid: false });

    fake.qrPayments.push({ id: "pay_qr", status: "captured", amount: DUE });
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
    expect(cash.gatewayPaymentId).toBe("pay_qr");
    expect(Number(cash.amount)).toBe(500);
    expect(cash.depositedAt).not.toBeNull();
    expect(cash.confirmedBy).toBe("razorpay");
  });
});

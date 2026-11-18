/**
 * Success-path coverage for POST /api/razorpay/webhook.
 *
 * 50-api-contracts.test.ts proves the endpoint REJECTS bad input (missing
 * signature, garbage signature, wrong-length hex, malformed JSON) — it
 * explicitly does not forge a valid signature. This file does: RAZORPAY_KEY_ID
 * is a test key and RAZORPAY_WEBHOOK_SECRET is a real secret in this dev
 * environment, so we can sign a body exactly the way
 * lib/razorpay.ts:verifyWebhookSignature expects and exercise the real
 * handler branches in app/api/razorpay/webhook/route.ts — payment.captured,
 * payment.failed, refund.created/refund.processed (partial and cumulative
 * full), replay idempotency, and an event for an id that doesn't exist.
 *
 * Every Order/Payment/Product/Variant/Inventory/GiftCard row here is created
 * by this file and owned by an actor this file creates — nothing pre-existing
 * is read or mutated. The secret itself is read only via process.env and is
 * never written into an assertion message or log line.
 */

import crypto from "crypto";
import { test, expect, describe, beforeAll, afterAll } from "bun:test";
import { pnPostJson, bodyOf, fileIp } from "../harness/net";
import { makeActor, destroyActor, type Actor, makeDelivery } from "../harness/session";
import { testId } from "../harness/env";
import { prisma } from "@/lib/prisma";
import { toPaise } from "@/lib/commerce/money";

const IP = fileIp(import.meta.url);
const WEBHOOK_URL = "/api/razorpay/webhook";

let customer: Actor;
let locationId: string;
const productIds: string[] = [];
const giftCardIds: string[] = [];

beforeAll(async () => {
  customer = await makeActor("webhookcustomer");

  const location = await prisma.outlet.create({
    data: {
      name: testId("wh-loc"),
      slug: testId("wh-loc").toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      status: "ACTIVE",
      addressLine1: "1 Test Lane",
      city: "Testville",
      state: "TS",
      pincode: "000000",
    },
    select: { id: true },
  });
  locationId = location.id;
}, 60_000);

afterAll(async () => {
  // Order first: deleting the actor's orders cascades away Payment,
  // OrderStockMovement, OrderItem, OrderStatusEvent and (via the user
  // relation) PointsLedger — before any Product/Variant is deleted, so
  // there's never a stale OrderStockMovement.variantId pointing at a variant
  // we're about to remove.
  if (customer) await destroyActor(customer);
  if (productIds.length) {
    await prisma.product.deleteMany({ where: { id: { in: productIds } } }); // cascades variant + inventory
  }
  if (giftCardIds.length) {
    await prisma.giftCard.deleteMany({ where: { id: { in: giftCardIds } } }); // cascades giftCardTransaction
  }
  if (locationId) {
    await prisma.outlet.delete({ where: { id: locationId } }).catch(() => {});
  }
}, 60_000);

/** Signs exactly the way lib/razorpay.ts:verifyWebhookSignature expects: HMAC-SHA256 hex digest of the raw body string, keyed on RAZORPAY_WEBHOOK_SECRET. Never logs or returns the secret itself. */
function signBody(body: string): string {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) throw new Error("RAZORPAY_WEBHOOK_SECRET is not set in this environment — cannot run this tier");
  return crypto.createHmac("sha256", secret).update(body).digest("hex");
}

async function postWebhook(payload: unknown): Promise<{ status: number; body: unknown }> {
  const raw = JSON.stringify(payload);
  const signature = signBody(raw);
  const res = await pnPostJson(WEBHOOK_URL, raw, {
    ip: IP,
    headers: { "x-razorpay-signature": signature },
  });
  return { status: res.status, body: await bodyOf(res) };
}

/** A namespaced Product + ProductVariant + Inventory row, isolated to this test — never a pre-existing variant. */
async function makeStockedVariant(available: number, reserved: number): Promise<{ variantId: string }> {
  const product = await prisma.product.create({
    data: {
      name: testId("webhook-plant"),
      slug: testId("webhook-plant"),
      status: "PUBLISHED",
    },
    select: { id: true },
  });
  productIds.push(product.id);

  const variant = await prisma.productVariant.create({
    data: {
      productId: product.id,
      name: "Default",
      sku: testId("SKU").toUpperCase(),
      price: 500,
    },
    select: { id: true },
  });

  await prisma.inventory.create({
    data: { variantId: variant.id, outletId: locationId, available, reserved },
  });

  return { variantId: variant.id };
}

interface OrderFixture {
  orderId: string;
  paymentId: string;
  razorpayOrderId: string;
  variantId: string;
}

async function makeOrder(opts: {
  totalRupees: number;
  quantity: number;
  availableStart: number;
  reservedStart: number;
  orderStatus: string;
  inventoryStatus: string;
  paymentStatus: string;
  refundedAmount?: number;
}): Promise<OrderFixture> {
  const { variantId } = await makeStockedVariant(opts.availableStart, opts.reservedStart);

  const order = await prisma.order.create({
    data: {
      orderNumber: testId("ord").toUpperCase(),
      userId: customer.userId,
      subtotal: opts.totalRupees,
      total: opts.totalRupees,
      status: opts.orderStatus,
      inventoryStatus: opts.inventoryStatus,
    },
    select: { id: true },
  });

  await prisma.orderStockMovement.create({
    data: {
      orderId: order.id,
      deliveryId: await makeDelivery(order.id, locationId),
      variantId,
      outletId: locationId,
      quantity: opts.quantity,
    },
  });

  const razorpayOrderId = testId("rzp_order");
  const payment = await prisma.payment.create({
    data: {
      orderId: order.id,
      razorpayOrderId,
      amount: opts.totalRupees,
      status: opts.paymentStatus,
      refundedAmount: opts.refundedAmount ?? 0,
    },
    select: { id: true },
  });

  return { orderId: order.id, paymentId: payment.id, razorpayOrderId, variantId };
}

// ---------------------------------------------------------------------------
// payment.captured
// ---------------------------------------------------------------------------

describe("payment.captured", () => {
  let fx: OrderFixture;
  const paymentEntityId = testId("rzp_pay");

  beforeAll(async () => {
    fx = await makeOrder({
      totalRupees: 500,
      quantity: 3,
      availableStart: 0,
      reservedStart: 3,
      orderStatus: "PENDING",
      inventoryStatus: "RESERVED",
      paymentStatus: "PENDING",
    });
  });

  test("captures the payment, confirms the order, and settles the reservation", async () => {
    const { status, body } = await postWebhook({
      event: "payment.captured",
      payload: {
        payment: { entity: { id: paymentEntityId, order_id: fx.razorpayOrderId, method: "card" } },
      },
    });
    expect(status, JSON.stringify(body)).toBe(200);

    const payment = await prisma.payment.findUniqueOrThrow({ where: { id: fx.paymentId } });
    expect(payment.status, "Payment.status after payment.captured").toBe("CAPTURED");
    expect(payment.razorpayPaymentId).toBe(paymentEntityId);

    const order = await prisma.order.findUniqueOrThrow({ where: { id: fx.orderId } });
    expect(order.status, "Order.status after payment.captured").toBe("CONFIRMED");
    expect(order.inventoryStatus, "Order.inventoryStatus after payment.captured").toBe("CAPTURED");

    const inv = await prisma.inventory.findFirstOrThrow({ where: { variantId: fx.variantId } });
    expect(inv.reserved, "capture should decrement reserved to 0").toBe(0);
    expect(inv.available, "capture never touches available — only reserved -> sold").toBe(0);
  });

  test("the SAME captured event delivered a second time is a no-op (idempotent)", async () => {
    const pointsBefore = await prisma.pointsLedger.count({ where: { orderId: fx.orderId } });
    const giftBefore = await prisma.giftCardTransaction.count({ where: { orderId: fx.orderId } });

    const { status, body } = await postWebhook({
      event: "payment.captured",
      payload: {
        payment: { entity: { id: paymentEntityId, order_id: fx.razorpayOrderId, method: "card" } },
      },
    });
    expect(status, JSON.stringify(body)).toBe(200);

    const payment = await prisma.payment.findUniqueOrThrow({ where: { id: fx.paymentId } });
    expect(payment.status).toBe("CAPTURED");
    const order = await prisma.order.findUniqueOrThrow({ where: { id: fx.orderId } });
    expect(order.status).toBe("CONFIRMED");
    expect(order.inventoryStatus).toBe("CAPTURED");

    const inv = await prisma.inventory.findFirstOrThrow({ where: { variantId: fx.variantId } });
    expect(inv.reserved, "a replayed capture must not double-decrement reserved stock").toBe(0);
    expect(inv.available).toBe(0);

    const pointsAfter = await prisma.pointsLedger.count({ where: { orderId: fx.orderId } });
    const giftAfter = await prisma.giftCardTransaction.count({ where: { orderId: fx.orderId } });
    expect(pointsAfter, "replayed captured webhook must not create PointsLedger rows").toBe(pointsBefore);
    expect(giftAfter, "replayed captured webhook must not create GiftCardTransaction rows").toBe(giftBefore);
  });
});

// ---------------------------------------------------------------------------
// payment.failed
// ---------------------------------------------------------------------------

describe("payment.failed", () => {
  let fx: OrderFixture;

  beforeAll(async () => {
    fx = await makeOrder({
      totalRupees: 300,
      quantity: 2,
      availableStart: 5,
      reservedStart: 2,
      orderStatus: "PENDING",
      inventoryStatus: "RESERVED",
      paymentStatus: "PENDING",
    });
  });

  test("marks the attempt FAILED but keeps the order and reservation open for a retry", async () => {
    const { status, body } = await postWebhook({
      event: "payment.failed",
      payload: {
        payment: { entity: { id: testId("rzp_pay"), order_id: fx.razorpayOrderId, method: "upi" } },
      },
    });
    expect(status, JSON.stringify(body)).toBe(200);

    const payment = await prisma.payment.findUniqueOrThrow({ where: { id: fx.paymentId } });
    expect(payment.status, "Payment.status after payment.failed").toBe("FAILED");

    const order = await prisma.order.findUniqueOrThrow({ where: { id: fx.orderId } });
    expect(order.status, "one failed attempt must not cancel a retryable order").toBe("PENDING");
    expect(order.inventoryStatus, "stock stays reserved for the retry").toBe("RESERVED");

    const inv = await prisma.inventory.findFirstOrThrow({ where: { variantId: fx.variantId } });
    expect(inv.available).toBe(5);
    expect(inv.reserved).toBe(2);
  });

  test("a retry captured on the same Razorpay order confirms it and takes the stock", async () => {
    const retryId = testId("rzp_pay");
    const { status, body } = await postWebhook({
      event: "payment.captured",
      payload: { payment: { entity: { id: retryId, order_id: fx.razorpayOrderId, method: "upi" } } },
    });
    expect(status, JSON.stringify(body)).toBe(200);

    const order = await prisma.order.findUniqueOrThrow({ where: { id: fx.orderId } });
    expect(order.status).toBe("CONFIRMED");
    expect(order.inventoryStatus, "MONEY BUG CHECK: a paid retry must capture the stock").toBe("CAPTURED");

    const inv = await prisma.inventory.findFirstOrThrow({ where: { variantId: fx.variantId } });
    expect(inv.reserved).toBe(0);
    expect(inv.available).toBe(5);
  });

  test("a late failure for the earlier attempt can't un-capture the payment", async () => {
    const { status } = await postWebhook({
      event: "payment.failed",
      payload: { payment: { entity: { id: testId("rzp_pay"), order_id: fx.razorpayOrderId, method: "upi" } } },
    });
    expect(status).toBe(200);

    const payment = await prisma.payment.findUniqueOrThrow({ where: { id: fx.paymentId } });
    expect(payment.status).toBe("CAPTURED");
    const order = await prisma.order.findUniqueOrThrow({ where: { id: fx.orderId } });
    expect(order.status).toBe("CONFIRMED");
  });
});

// ---------------------------------------------------------------------------
// refund.processed — full refund reverses loyalty + gift card, replay-safe
// ---------------------------------------------------------------------------

describe("refund.processed — full refund", () => {
  let fx: OrderFixture;
  let giftCardId: string;

  beforeAll(async () => {
    fx = await makeOrder({
      totalRupees: 800,
      quantity: 4,
      availableStart: 0,
      reservedStart: 0, // already captured/sold before this fixture starts
      orderStatus: "CONFIRMED",
      inventoryStatus: "CAPTURED",
      paymentStatus: "CAPTURED",
    });

    await prisma.pointsLedger.create({
      data: { userId: customer.userId, delta: 40, reason: "EARNED_ORDER", orderId: fx.orderId },
    });

    const giftCard = await prisma.giftCard.create({
      data: { code: testId("GIFT").toUpperCase(), initialAmount: 1000 },
      select: { id: true },
    });
    giftCardId = giftCard.id;
    giftCardIds.push(giftCardId);

    await prisma.giftCardTransaction.create({
      data: { giftCardId, userId: customer.userId, orderId: fx.orderId, amount: -200, reason: "SPEND" },
    });
  });

  test("marks REFUNDED, restocks, reverses points, and refunds the gift card", async () => {
    const { status, body } = await postWebhook({
      event: "refund.processed",
      payload: {
        payment: {
          entity: { id: testId("rzp_pay"), order_id: fx.razorpayOrderId, amount_refunded: toPaise(800) },
        },
        refund: { entity: { amount: toPaise(800) } },
      },
    });
    expect(status, JSON.stringify(body)).toBe(200);

    const payment = await prisma.payment.findUniqueOrThrow({ where: { id: fx.paymentId } });
    expect(payment.status).toBe("REFUNDED");
    expect(Number(payment.refundedAmount)).toBe(800);

    const order = await prisma.order.findUniqueOrThrow({ where: { id: fx.orderId } });
    expect(order.status).toBe("REFUNDED");
    expect(order.inventoryStatus).toBe("RELEASED");

    const inv = await prisma.inventory.findFirstOrThrow({ where: { variantId: fx.variantId } });
    expect(inv.available, "a full refund should fully restock").toBe(4);

    const reversal = await prisma.pointsLedger.findFirst({
      where: { orderId: fx.orderId, reason: "REFUNDED_ORDER" },
    });
    expect(reversal?.delta, "points earned on this order should be clawed back").toBe(-40);

    const refundTxn = await prisma.giftCardTransaction.findFirst({
      where: { orderId: fx.orderId, reason: "REFUND" },
    });
    expect(Number(refundTxn?.amount), "gift-card spend should be returned").toBe(200);
  });

  test("delivering the same full-refund event again does not double-reverse anything", async () => {
    const { status } = await postWebhook({
      event: "refund.processed",
      payload: {
        payment: {
          entity: { id: testId("rzp_pay"), order_id: fx.razorpayOrderId, amount_refunded: toPaise(800) },
        },
        refund: { entity: { amount: toPaise(800) } },
      },
    });
    expect(status).toBe(200);

    const pointsReversals = await prisma.pointsLedger.count({
      where: { orderId: fx.orderId, reason: "REFUNDED_ORDER" },
    });
    expect(pointsReversals, "MONEY BUG CHECK: a replayed full-refund webhook must not double-reverse points").toBe(1);

    const refundTxns = await prisma.giftCardTransaction.count({
      where: { orderId: fx.orderId, reason: "REFUND" },
    });
    expect(refundTxns, "MONEY BUG CHECK: a replayed full-refund webhook must not double-refund the gift card").toBe(
      1
    );

    const inv = await prisma.inventory.findFirstOrThrow({ where: { variantId: fx.variantId } });
    expect(inv.available, "MONEY BUG CHECK: replayed refund must not double-restock").toBe(4);
  });
});

// ---------------------------------------------------------------------------
// Partial refund, then a second partial that completes the cumulative total
// ---------------------------------------------------------------------------

describe("refund — partial, then cumulative full", () => {
  let fx: OrderFixture;

  beforeAll(async () => {
    fx = await makeOrder({
      totalRupees: 1000,
      quantity: 5,
      availableStart: 0,
      reservedStart: 0,
      orderStatus: "CONFIRMED",
      inventoryStatus: "CAPTURED",
      paymentStatus: "CAPTURED",
    });
  });

  test("a partial refund marks PARTIALLY_REFUNDED and does not touch inventory", async () => {
    const { status, body } = await postWebhook({
      event: "refund.created",
      payload: {
        payment: {
          entity: { id: testId("rzp_pay"), order_id: fx.razorpayOrderId, amount_refunded: toPaise(400) },
        },
        refund: { entity: { amount: toPaise(400) } },
      },
    });
    expect(status, JSON.stringify(body)).toBe(200);

    const payment = await prisma.payment.findUniqueOrThrow({ where: { id: fx.paymentId } });
    expect(payment.status).toBe("PARTIALLY_REFUNDED");
    expect(Number(payment.refundedAmount)).toBe(400);

    const order = await prisma.order.findUniqueOrThrow({ where: { id: fx.orderId } });
    expect(order.status, "a partial refund must not flip the order to REFUNDED").toBe("CONFIRMED");
    expect(order.inventoryStatus).toBe("CAPTURED");

    const inv = await prisma.inventory.findFirstOrThrow({ where: { variantId: fx.variantId } });
    expect(inv.available, "a partial refund must not restock").toBe(0);
  });

  test("a second partial refund bringing the CUMULATIVE total to full -> REFUNDED", async () => {
    const { status, body } = await postWebhook({
      event: "refund.processed",
      payload: {
        payment: {
          entity: { id: testId("rzp_pay"), order_id: fx.razorpayOrderId, amount_refunded: toPaise(1000) },
        },
        refund: { entity: { amount: toPaise(600) } },
      },
    });
    expect(status, JSON.stringify(body)).toBe(200);

    const payment = await prisma.payment.findUniqueOrThrow({ where: { id: fx.paymentId } });
    expect(payment.status, "cumulative refund total reaching the full amount should resolve REFUNDED").toBe(
      "REFUNDED"
    );
    expect(Number(payment.refundedAmount)).toBe(1000);

    const order = await prisma.order.findUniqueOrThrow({ where: { id: fx.orderId } });
    expect(order.status).toBe("REFUNDED");
    expect(order.inventoryStatus).toBe("RELEASED");

    const inv = await prisma.inventory.findFirstOrThrow({ where: { variantId: fx.variantId } });
    expect(inv.available).toBe(5);
  });
});

// ---------------------------------------------------------------------------
// Unknown order/payment id
// ---------------------------------------------------------------------------

describe("event for an order/payment id that does not exist", () => {
  test("payment.captured for a razorpayOrderId nobody has -> 200 idempotent no-op, not a 500", async () => {
    const { status, body } = await postWebhook({
      event: "payment.captured",
      payload: {
        payment: {
          entity: { id: testId("rzp_pay"), order_id: testId("rzp_order_nosuch"), method: "card" },
        },
      },
    });
    expect(status, JSON.stringify(body)).toBe(200);
    expect(body).toEqual({ ok: true });
  });
});

// ---------------------------------------------------------------------------
// Amount mismatch against the order total — documenting actual behaviour.
// Per CONSTRAINTS this is reported, not fixed.
// ---------------------------------------------------------------------------

describe("amount mismatch against the order total", () => {
  test("FINDING: payment.captured never reads the payload's amount — it captures regardless", async () => {
    const fx = await makeOrder({
      totalRupees: 500,
      quantity: 1,
      availableStart: 0,
      reservedStart: 1,
      orderStatus: "PENDING",
      inventoryStatus: "RESERVED",
      paymentStatus: "PENDING",
    });

    // No `amount` field anywhere in this payload. route.ts's payment.captured
    // branch reads only id/order_id/method from payload.payment.entity — it
    // never compares anything against Payment.amount.
    const { status, body } = await postWebhook({
      event: "payment.captured",
      payload: {
        payment: { entity: { id: testId("rzp_pay"), order_id: fx.razorpayOrderId, method: "upi" } },
      },
    });
    expect(status, JSON.stringify(body)).toBe(200);

    const payment = await prisma.payment.findUniqueOrThrow({ where: { id: fx.paymentId } });
    expect(
      payment.status,
      "FINDING: payment.captured trusts the order_id/payment_id match alone and never validates amount"
    ).toBe("CAPTURED");
  });

  test("FINDING: refund.processed accepts a cumulative amount_refunded greater than the payment's own amount", async () => {
    const fx = await makeOrder({
      totalRupees: 500,
      quantity: 1,
      availableStart: 0,
      reservedStart: 0,
      orderStatus: "CONFIRMED",
      inventoryStatus: "CAPTURED",
      paymentStatus: "CAPTURED",
    });

    const { status, body } = await postWebhook({
      event: "refund.processed",
      payload: {
        payment: {
          entity: {
            id: testId("rzp_pay"),
            order_id: fx.razorpayOrderId,
            amount_refunded: toPaise(5000), // 10x the order's real ₹500 total
          },
        },
        refund: { entity: { amount: toPaise(5000) } },
      },
    });
    expect(status, JSON.stringify(body)).toBe(200);

    const payment = await prisma.payment.findUniqueOrThrow({ where: { id: fx.paymentId } });
    expect(payment.status).toBe("REFUNDED");
    expect(
      Number(payment.refundedAmount),
      "FINDING: no cap against Payment.amount — refundedAmount is stored exactly as claimed, even far past what was ever charged"
    ).toBe(5000);
  });
});

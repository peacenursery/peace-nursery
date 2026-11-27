/**
 * Success-path coverage for POST /api/cashfree/webhook.
 *
 * 50-api-contracts.test.ts proves the endpoint REJECTS bad input (missing
 * signature, garbage signature, malformed JSON) — it does not forge a valid
 * signature. This file does: CASHFREE_SECRET_KEY is a sandbox/dev secret in
 * this environment, so we can sign a body exactly the way
 * lib/cashfree.ts:verifyCashfreeWebhook expects and exercise the real handler
 * branches in app/api/cashfree/webhook/route.ts — PAYMENT_SUCCESS,
 * PAYMENT_FAILED, REFUND_STATUS (partial and cumulative full), replay
 * idempotency, an underpaid success, and an event for an order nobody has.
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

const IP = fileIp(import.meta.url);
const WEBHOOK_URL = "/api/cashfree/webhook";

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
  // Order first: deleting the actor's orders cascades away Payment, Refund,
  // OrderStockMovement, OrderItem, OrderStatusEvent and (via the user
  // relation) PointsLedger — before any Product/Variant is deleted.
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

/** Signs exactly the way lib/cashfree.ts:verifyCashfreeWebhook expects: base64 HMAC-SHA256 of timestamp + raw body, keyed on CASHFREE_SECRET_KEY. Never logs or returns the secret itself. */
function signBody(timestamp: string, body: string): string {
  const secret = process.env.CASHFREE_SECRET_KEY;
  if (!secret) throw new Error("CASHFREE_SECRET_KEY is not set in this environment — cannot run this tier");
  return crypto.createHmac("sha256", secret).update(timestamp + body).digest("base64");
}

async function postWebhook(payload: unknown): Promise<{ status: number; body: unknown }> {
  const raw = JSON.stringify(payload);
  const timestamp = String(Date.now());
  const res = await pnPostJson(WEBHOOK_URL, raw, {
    ip: IP,
    headers: { "x-webhook-signature": signBody(timestamp, raw), "x-webhook-timestamp": timestamp },
  });
  return { status: res.status, body: await bodyOf(res) };
}

/** Cashfree's payment event for one of our orders. Amounts in rupees, as Cashfree sends them. */
const paymentEvent = (type: string, gatewayOrderId: string, rupees: number, status = "SUCCESS", group = "upi") => ({
  type,
  data: {
    order: { order_id: gatewayOrderId, order_amount: rupees },
    payment: { cf_payment_id: testId("cf_pay"), payment_status: status, payment_amount: rupees, payment_group: group },
  },
});

/** Cashfree's refund event. One made in the Cashfree dashboard has no refund_id of ours. */
const refundEvent = (gatewayOrderId: string, rupees: number, cfRefundId = testId("cf_refund"), status = "SUCCESS") => ({
  type: "REFUND_STATUS_WEBHOOK",
  data: {
    refund: {
      cf_refund_id: cfRefundId,
      refund_id: testId("dash_refund"),
      order_id: gatewayOrderId,
      refund_amount: rupees,
      refund_status: status,
      status_description: undefined as string | undefined,
    },
  },
});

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
  gatewayOrderId: string;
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

  const gatewayOrderId = testId("pn_cf");
  const payment = await prisma.payment.create({
    data: { orderId: order.id, gatewayOrderId, amount: opts.totalRupees, status: opts.paymentStatus },
    select: { id: true },
  });

  return { orderId: order.id, paymentId: payment.id, gatewayOrderId, variantId };
}

const pendingOrder = (totalRupees: number, quantity: number, availableStart = 0) =>
  makeOrder({
    totalRupees,
    quantity,
    availableStart,
    reservedStart: quantity,
    orderStatus: "PENDING",
    inventoryStatus: "RESERVED",
    paymentStatus: "PENDING",
  });

const paidOrder = (totalRupees: number, quantity: number) =>
  makeOrder({
    totalRupees,
    quantity,
    availableStart: 0,
    reservedStart: 0, // already captured/sold before this fixture starts
    orderStatus: "CONFIRMED",
    inventoryStatus: "CAPTURED",
    paymentStatus: "CAPTURED",
  });

// ---------------------------------------------------------------------------
// PAYMENT_SUCCESS
// ---------------------------------------------------------------------------

describe("PAYMENT_SUCCESS_WEBHOOK", () => {
  let fx: OrderFixture;
  let event: ReturnType<typeof paymentEvent>;

  beforeAll(async () => {
    fx = await pendingOrder(500, 3);
    event = paymentEvent("PAYMENT_SUCCESS_WEBHOOK", fx.gatewayOrderId, 500, "SUCCESS", "credit_card");
  });

  test("captures the payment, confirms the order, and settles the reservation", async () => {
    const { status, body } = await postWebhook(event);
    expect(status, JSON.stringify(body)).toBe(200);

    const payment = await prisma.payment.findUniqueOrThrow({ where: { id: fx.paymentId } });
    expect(payment.status, "Payment.status after PAYMENT_SUCCESS").toBe("CAPTURED");
    expect(payment.gatewayPaymentId).toBe(event.data.payment.cf_payment_id);
    expect(payment.method).toBe("credit_card");

    const order = await prisma.order.findUniqueOrThrow({ where: { id: fx.orderId } });
    expect(order.status, "Order.status after PAYMENT_SUCCESS").toBe("CONFIRMED");
    expect(order.inventoryStatus, "Order.inventoryStatus after PAYMENT_SUCCESS").toBe("CAPTURED");

    const inv = await prisma.inventory.findFirstOrThrow({ where: { variantId: fx.variantId } });
    expect(inv.reserved, "capture should decrement reserved to 0").toBe(0);
    expect(inv.available, "capture never touches available — only reserved -> sold").toBe(0);
  });

  test("the SAME success event delivered a second time is a no-op (idempotent)", async () => {
    const pointsBefore = await prisma.pointsLedger.count({ where: { orderId: fx.orderId } });
    const giftBefore = await prisma.giftCardTransaction.count({ where: { orderId: fx.orderId } });

    const { status, body } = await postWebhook(event);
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
    expect(pointsAfter, "replayed success webhook must not create PointsLedger rows").toBe(pointsBefore);
    expect(giftAfter, "replayed success webhook must not create GiftCardTransaction rows").toBe(giftBefore);
  });

  test("MONEY CHECK: a success for less than was asked does not confirm the order", async () => {
    const short = await pendingOrder(500, 1);
    const { status } = await postWebhook(paymentEvent("PAYMENT_SUCCESS_WEBHOOK", short.gatewayOrderId, 499));
    expect(status).toBe(200);

    const payment = await prisma.payment.findUniqueOrThrow({ where: { id: short.paymentId } });
    expect(payment.status, "an underpaid success must leave the payment PENDING").toBe("PENDING");
    const order = await prisma.order.findUniqueOrThrow({ where: { id: short.orderId } });
    expect(order.status).toBe("PENDING");
    expect(order.inventoryStatus).toBe("RESERVED");
  });
});

describe("PAYMENT_SUCCESS after the order closed", () => {
  test("money for an order the sweep already cancelled is refunded, not used to confirm it", async () => {
    const fx = await makeOrder({
      totalRupees: 500,
      quantity: 1,
      availableStart: 1,
      reservedStart: 0,
      orderStatus: "CANCELLED",
      inventoryStatus: "RELEASED",
      paymentStatus: "PENDING",
    });
    const { status } = await postWebhook(paymentEvent("PAYMENT_SUCCESS_WEBHOOK", fx.gatewayOrderId, 500));
    expect(status).toBe(200);

    const order = await prisma.order.findUniqueOrThrow({ where: { id: fx.orderId } });
    expect(order.status, "a late payment must not revive a cancelled order").toBe("CANCELLED");
    const inv = await prisma.inventory.findFirstOrThrow({ where: { variantId: fx.variantId } });
    expect(inv.available, "released stock stays on sale").toBe(1);
    // The refund is attempted (it FAILS here: the sandbox has no such order).
    const refunds = await prisma.refund.count({ where: { orderId: fx.orderId } });
    expect(refunds, "a refund must be issued for money taken on a closed order").toBe(1);
  });

  test("a success replayed onto a refunded order changes nothing", async () => {
    const fx = await makeOrder({
      totalRupees: 300,
      quantity: 1,
      availableStart: 1,
      reservedStart: 0,
      orderStatus: "REFUNDED",
      inventoryStatus: "RELEASED",
      paymentStatus: "REFUNDED",
    });
    await postWebhook(paymentEvent("PAYMENT_SUCCESS_WEBHOOK", fx.gatewayOrderId, 300));
    const payment = await prisma.payment.findUniqueOrThrow({ where: { id: fx.paymentId } });
    expect(payment.status).toBe("REFUNDED");
    const order = await prisma.order.findUniqueOrThrow({ where: { id: fx.orderId } });
    expect(order.status).toBe("REFUNDED");
  });

  test("a signed event older than five minutes is refused as a replay", async () => {
    const fx = await pendingOrder(200, 1);
    const raw = JSON.stringify(paymentEvent("PAYMENT_SUCCESS_WEBHOOK", fx.gatewayOrderId, 200));
    const timestamp = String(Date.now() - 10 * 60_000);
    const res = await pnPostJson(WEBHOOK_URL, raw, {
      ip: IP,
      headers: { "x-webhook-signature": signBody(timestamp, raw), "x-webhook-timestamp": timestamp },
    });
    expect(res.status).toBe(400);
    const order = await prisma.order.findUniqueOrThrow({ where: { id: fx.orderId } });
    expect(order.status).toBe("PENDING");
  });
});

// ---------------------------------------------------------------------------
// PAYMENT_FAILED
// ---------------------------------------------------------------------------

describe("PAYMENT_FAILED_WEBHOOK", () => {
  let fx: OrderFixture;

  beforeAll(async () => {
    fx = await pendingOrder(300, 2, 5);
  });

  test("marks the attempt FAILED but keeps the order and reservation open for a retry", async () => {
    const { status, body } = await postWebhook(paymentEvent("PAYMENT_FAILED_WEBHOOK", fx.gatewayOrderId, 300, "FAILED"));
    expect(status, JSON.stringify(body)).toBe(200);

    const payment = await prisma.payment.findUniqueOrThrow({ where: { id: fx.paymentId } });
    expect(payment.status, "Payment.status after PAYMENT_FAILED").toBe("FAILED");

    const order = await prisma.order.findUniqueOrThrow({ where: { id: fx.orderId } });
    expect(order.status, "one failed attempt must not cancel a retryable order").toBe("PENDING");
    expect(order.inventoryStatus, "stock stays reserved for the retry").toBe("RESERVED");

    const inv = await prisma.inventory.findFirstOrThrow({ where: { variantId: fx.variantId } });
    expect(inv.available).toBe(5);
    expect(inv.reserved).toBe(2);
  });

  test("a retry that succeeds on the same Cashfree order confirms it and takes the stock", async () => {
    const { status, body } = await postWebhook(paymentEvent("PAYMENT_SUCCESS_WEBHOOK", fx.gatewayOrderId, 300));
    expect(status, JSON.stringify(body)).toBe(200);

    const order = await prisma.order.findUniqueOrThrow({ where: { id: fx.orderId } });
    expect(order.status).toBe("CONFIRMED");
    expect(order.inventoryStatus, "MONEY BUG CHECK: a paid retry must capture the stock").toBe("CAPTURED");

    const inv = await prisma.inventory.findFirstOrThrow({ where: { variantId: fx.variantId } });
    expect(inv.reserved).toBe(0);
    expect(inv.available).toBe(5);
  });

  test("a late failure (or a dropped attempt) can't un-capture the payment", async () => {
    for (const type of ["PAYMENT_FAILED_WEBHOOK", "PAYMENT_USER_DROPPED_WEBHOOK"]) {
      const { status } = await postWebhook(paymentEvent(type, fx.gatewayOrderId, 300, "FAILED"));
      expect(status).toBe(200);
    }

    const payment = await prisma.payment.findUniqueOrThrow({ where: { id: fx.paymentId } });
    expect(payment.status).toBe("CAPTURED");
    const order = await prisma.order.findUniqueOrThrow({ where: { id: fx.orderId } });
    expect(order.status).toBe("CONFIRMED");
  });
});

// ---------------------------------------------------------------------------
// REFUND_STATUS — full refund reverses loyalty + gift card, replay-safe
// ---------------------------------------------------------------------------

describe("REFUND_STATUS_WEBHOOK — full refund", () => {
  let fx: OrderFixture;
  const cfRefundId = testId("cf_refund");

  beforeAll(async () => {
    fx = await paidOrder(800, 4);

    await prisma.pointsLedger.create({
      data: { userId: customer.userId, delta: 40, reason: "EARNED_ORDER", orderId: fx.orderId },
    });

    const giftCard = await prisma.giftCard.create({
      data: { code: testId("GIFT").toUpperCase(), initialAmount: 1000 },
      select: { id: true },
    });
    giftCardIds.push(giftCard.id);

    await prisma.giftCardTransaction.create({
      data: { giftCardId: giftCard.id, userId: customer.userId, orderId: fx.orderId, amount: -200, reason: "SPEND" },
    });
  });

  test("marks REFUNDED, restocks, reverses points, and refunds the gift card", async () => {
    const { status, body } = await postWebhook(refundEvent(fx.gatewayOrderId, 800, cfRefundId));
    expect(status, JSON.stringify(body)).toBe(200);

    const payment = await prisma.payment.findUniqueOrThrow({ where: { id: fx.paymentId } });
    expect(payment.status).toBe("REFUNDED");
    expect(Number(payment.refundedAmount)).toBe(800);

    // A refund made in the Cashfree dashboard gets a Refund row of its own.
    const rows = await prisma.refund.findMany({ where: { orderId: fx.orderId } });
    expect(rows.map((r) => [r.status, Number(r.amount), r.gatewayRefundId])).toEqual([["PROCESSED", 800, cfRefundId]]);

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

  test("delivering the same refund event again does not double-count or double-reverse", async () => {
    const { status } = await postWebhook(refundEvent(fx.gatewayOrderId, 800, cfRefundId));
    expect(status).toBe(200);

    expect(
      await prisma.refund.count({ where: { orderId: fx.orderId } }),
      "MONEY BUG CHECK: one Refund row per Cashfree refund"
    ).toBe(1);
    const payment = await prisma.payment.findUniqueOrThrow({ where: { id: fx.paymentId } });
    expect(Number(payment.refundedAmount)).toBe(800);

    const pointsReversals = await prisma.pointsLedger.count({
      where: { orderId: fx.orderId, reason: "REFUNDED_ORDER" },
    });
    expect(pointsReversals, "MONEY BUG CHECK: a replayed full-refund webhook must not double-reverse points").toBe(1);

    const refundTxns = await prisma.giftCardTransaction.count({
      where: { orderId: fx.orderId, reason: "REFUND" },
    });
    expect(refundTxns, "MONEY BUG CHECK: a replayed full-refund webhook must not double-refund the gift card").toBe(1);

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
    fx = await paidOrder(1000, 5);
  });

  test("a partial refund marks PARTIALLY_REFUNDED and does not touch inventory", async () => {
    const { status, body } = await postWebhook(refundEvent(fx.gatewayOrderId, 400));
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
    const { status, body } = await postWebhook(refundEvent(fx.gatewayOrderId, 600));
    expect(status, JSON.stringify(body)).toBe(200);

    const payment = await prisma.payment.findUniqueOrThrow({ where: { id: fx.paymentId } });
    expect(payment.status, "cumulative refund total reaching the full amount should resolve REFUNDED").toBe("REFUNDED");
    expect(Number(payment.refundedAmount)).toBe(1000);

    const order = await prisma.order.findUniqueOrThrow({ where: { id: fx.orderId } });
    expect(order.status).toBe("REFUNDED");
    expect(order.inventoryStatus).toBe("RELEASED");

    const inv = await prisma.inventory.findFirstOrThrow({ where: { variantId: fx.variantId } });
    expect(inv.available).toBe(5);
  });

  test("a refund cancelled at the bank records nothing", async () => {
    const before = await prisma.refund.count({ where: { orderId: fx.orderId } });
    const { status } = await postWebhook(refundEvent(fx.gatewayOrderId, 100, testId("cf_refund"), "CANCELLED"));
    expect(status).toBe(200);
    expect(await prisma.refund.count({ where: { orderId: fx.orderId } })).toBe(before);
  });
});

// ---------------------------------------------------------------------------
// A refund we asked for: Cashfree's refund_id is our Refund row's id
// ---------------------------------------------------------------------------

describe("refund we asked for", () => {
  test("SUCCESS marks our row PROCESSED; a bank failure marks it FAILED with Cashfree's reason", async () => {
    const fx = await paidOrder(600, 1);
    const ok = await prisma.refund.create({ data: { orderId: fx.orderId, amount: 100, reason: "test", status: "PROCESSED" } });
    const bad = await prisma.refund.create({ data: { orderId: fx.orderId, amount: 50, reason: "test", status: "PROCESSED" } });

    const success = refundEvent(fx.gatewayOrderId, 100);
    success.data.refund.refund_id = ok.id;
    expect((await postWebhook(success)).status).toBe(200);

    const failed = refundEvent(fx.gatewayOrderId, 50, testId("cf_refund"), "CANCELLED");
    failed.data.refund.refund_id = bad.id;
    failed.data.refund.status_description = "Account closed";
    expect((await postWebhook(failed)).status).toBe(200);

    const [okAfter, badAfter] = await Promise.all([
      prisma.refund.findUniqueOrThrow({ where: { id: ok.id } }),
      prisma.refund.findUniqueOrThrow({ where: { id: bad.id } }),
    ]);
    expect(okAfter.status).toBe("PROCESSED");
    expect(okAfter.gatewayRefundId).toBe(success.data.refund.cf_refund_id);
    expect(badAfter.status).toBe("FAILED");
    expect(badAfter.error).toBe("Account closed");

    // Only the processed ₹100 counts toward the refunded total.
    const payment = await prisma.payment.findUniqueOrThrow({ where: { id: fx.paymentId } });
    expect(payment.status).toBe("PARTIALLY_REFUNDED");
    expect(Number(payment.refundedAmount)).toBe(100);
  });

  test("MONEY CHECK: the refunded total never exceeds what was charged", async () => {
    const fx = await paidOrder(500, 1);
    const { status } = await postWebhook(refundEvent(fx.gatewayOrderId, 5000));
    expect(status).toBe(200);
    const payment = await prisma.payment.findUniqueOrThrow({ where: { id: fx.paymentId } });
    expect(payment.status).toBe("REFUNDED");
    expect(Number(payment.refundedAmount), "capped at the ₹500 actually charged").toBe(500);
  });
});

// ---------------------------------------------------------------------------
// Unknown order / event
// ---------------------------------------------------------------------------

describe("event for an order nobody has", () => {
  test("PAYMENT_SUCCESS for an unknown Cashfree order -> 200 no-op, not a 500", async () => {
    const { status, body } = await postWebhook(paymentEvent("PAYMENT_SUCCESS_WEBHOOK", testId("pn_cf_nosuch"), 100));
    expect(status, JSON.stringify(body)).toBe(200);
    expect(body).toEqual({ ok: true });
  });

  test("an unknown event type -> 200, so Cashfree stops retrying", async () => {
    const { status, body } = await postWebhook({ type: "SETTLEMENT_WEBHOOK", data: { order: { order_id: testId("x") } } });
    expect(status, JSON.stringify(body)).toBe(200);
  });
});

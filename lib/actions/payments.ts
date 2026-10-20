"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { createOrder } from "@/lib/actions/orders";
import { createRazorpayOrder, verifyPaymentSignature, razorpay } from "@/lib/razorpay";
import { toPaise } from "@/lib/commerce";
import type { Payments } from "razorpay/dist/types/payments";
import { captureOrderInventory, releaseOrderInventory } from "@/lib/inventory-reservation";
import { offerDeliveries } from "@/lib/deliveries";
import { createNotification } from "@/lib/notify";
import { invalidateOrders } from "@/lib/cache/invalidate";
import { parseCheckoutInput, parseVerifyPayment } from "@/lib/validation/checkout";
import { COD_ENABLED } from "@/lib/constants";

/**
 * Why the order couldn't be placed, in words for the customer. Returned, not
 * thrown: a thrown message is replaced by a generic one in production, and
 * "your total changed" or "the Areca just sold out" is the whole point.
 */
export type PaymentInitFailure = { error: string; priceChanged?: boolean };

export interface PaymentInitResult {
  /** True when no Razorpay charge is needed now: a gift card covered the
   *  whole bill, or the customer chose cash on delivery. */
  fullySettled?: boolean;
  orderId: string;
  paymentId: string;
  razorpayOrderId: string;
  amount: number;
  currency: string;
  key: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  orderNumber: string;
}

export async function initiatePayment(raw: {
  addressId: string;
  couponCode?: string;
  redeemPoints?: number;
  giftCardCode?: string;
  paymentMethod?: "ONLINE" | "COD";
  expectedTotal?: number;
}): Promise<PaymentInitResult | PaymentInitFailure> {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Not authenticated");
  const data = parseCheckoutInput(raw);
  const cod = data.paymentMethod === "COD";
  if (cod && !COD_ENABLED) throw new Error("Cash on delivery is not available");

  let order: Awaited<ReturnType<typeof createOrder>>;
  try {
    order = await createOrder({
      addressId: data.addressId,
      ...(data.couponCode ? { couponCode: data.couponCode } : {}),
      ...(data.redeemPoints ? { redeemPoints: data.redeemPoints } : {}),
      ...(data.giftCardCode ? { giftCardCode: data.giftCardCode } : {}),
      ...(data.expectedTotal !== undefined ? { expectedTotal: data.expectedTotal } : {}),
    });
  } catch (error) {
    // Only our own messages are for the customer; a database or library
    // error stays a generic failure.
    if (!(error instanceof Error) || error.constructor !== Error) throw error;
    const priceChanged = error.message.startsWith("PRICE_CHANGED: ");
    return { error: error.message.replace(/^PRICE_CHANGED: /, ""), priceChanged };
  }

  // What Razorpay is actually asked for: the total, less anything already
  // settled by gift card. `order.total` stays the full price of the order —
  // a gift card is a tender, not a discount.
  const amountPaise = Math.max(
    0,
    toPaise(Number(order.total)) - toPaise(Number(order.giftCardAmount))
  );

  if (amountPaise === 0 || cod) {
    // Nothing to charge online: either a gift card covered the lot, or the
    // rider collects cash at the door. Confirm and capture inventory here, on
    // the same path verifyPayment would have taken. A COD payment stays
    // PENDING until the order is marked DELIVERED (see updateOrderStatus).
    const codDue = cod && amountPaise > 0;
    const payment = await prisma.payment.create({
      data: {
        orderId: order.id,
        amount: amountPaise / 100,
        currency: "INR",
        status: codDue ? "PENDING" : "CAPTURED",
        method: codDue ? "COD" : "GIFT_CARD",
      },
    });

    await prisma.order.update({
      where: { id: order.id },
      data: { status: "CONFIRMED" },
    });
    await captureOrderInventory(order.id);
    await offerDeliveries(order.id);

    await createNotification({
      userId: session.user.id,
      type: "PAYMENT",
      title: `Order ${order.orderNumber} confirmed`,
      message: codDue
        ? `Pay ₹${(amountPaise / 100).toLocaleString("en-IN")} in cash when it arrives. We're preparing your order.`
        : "Paid in full with your gift card. We're preparing your order.",
      link: `/account/orders/${order.id}`,
    });

    invalidateOrders(order.id);

    return {
      orderId: order.id,
      paymentId: payment.id,
      razorpayOrderId: "",
      amount: 0,
      currency: "INR",
      key: "",
      customerName: "",
      customerEmail: "",
      customerPhone: "",
      orderNumber: order.orderNumber,
      fullySettled: true,
    };
  }

  const razorpayOrder = await createRazorpayOrder(
    amountPaise,
    "INR",
    order.orderNumber
  );

  const payment = await prisma.payment.create({
    data: {
      orderId: order.id,
      razorpayOrderId: razorpayOrder.id,
      // What was charged, which is not the order total when a gift card paid
      // part of it. verifyPayment compares Razorpay's captured amount against
      // THIS, not against order.total.
      amount: amountPaise / 100,
      currency: "INR",
      status: "PENDING",
    },
  });

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { name: true, email: true, phone: true },
  });

  const address = await prisma.address.findUnique({
    where: { id: data.addressId },
    select: { phone: true },
  });

  return {
    orderId: order.id,
    paymentId: payment.id,
    razorpayOrderId: razorpayOrder.id,
    amount: amountPaise,
    currency: "INR",
    key: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY_ID!,
    customerName: user?.name || "",
    customerEmail: user?.email || "",
    customerPhone: address?.phone || user?.phone || "",
    orderNumber: order.orderNumber,
  };
}

export async function verifyPayment(raw: {
  razorpayPaymentId: string;
  razorpayOrderId: string;
  razorpaySignature: string;
}): Promise<{ success: boolean; orderId: string; error?: string }> {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Not authenticated");
  const data = parseVerifyPayment(raw);

  const payment = await prisma.payment.findFirst({
    where: { razorpayOrderId: data.razorpayOrderId },
    include: { order: true },
  });

  if (!payment) throw new Error("Payment record not found");

  // Tie the caller to the payment: the signature check proves the
  // (order_id, payment_id) pair came from Razorpay checkout, but not that
  // the session user is the one who owns this order.
  if (payment.order.userId !== session.user.id) {
    throw new Error("Not authorized to verify this payment");
  }

  // Idempotent: already confirmed by a previous call (or the webhook) —
  // don't re-run signature/capture verification or re-decrement inventory.
  if (payment.status === "CAPTURED") {
    return { success: true, orderId: payment.orderId };
  }

  const isValid = verifyPaymentSignature(
    data.razorpayOrderId,
    data.razorpayPaymentId,
    data.razorpaySignature
  );

  if (!isValid) {
    await prisma.payment.update({
      where: { id: payment.id },
      data: {
        status: "FAILED",
        razorpayPaymentId: data.razorpayPaymentId,
      },
    });

    // Idempotent — a no-op if this order's stock was already released
    // (e.g. by the webhook's payment.failed handler, or a stale sweep).
    await releaseOrderInventory(payment.orderId);

    return {
      success: false,
      orderId: payment.orderId,
      error: "Payment verification failed",
    };
  }

  // A valid signature only proves the (order_id, payment_id) pair
  // originated from Razorpay checkout — it does NOT prove the payment was
  // actually captured, nor that its amount matches the order. Fetch the
  // payment from Razorpay's API server-side and assert both before
  // confirming the order.
  //
  // Money: razorpayPayment.amount is in PAISE (Razorpay's native unit).
  // payment.amount is a Decimal in RUPEES holding what we actually asked
  // Razorpay for. We convert it to paise exactly once (toPaise) and compare
  // integer paise to integer paise.
  //
  // Compared against payment.amount, NOT order.total: when a gift card paid
  // part of an order the two differ, and asserting against the total would
  // reject every legitimate part-gift-card payment.
  let razorpayPayment: Payments.RazorpayPayment;
  try {
    razorpayPayment = await razorpay.payments.fetch(data.razorpayPaymentId);
  } catch {
    // The API call itself failed (network/timeout/etc). We cannot confirm
    // capture, so we must NOT mark the order CONFIRMED or capture
    // inventory — that would trust the client-supplied signature alone,
    // exactly the gap this fix closes. Leave payment/order as-is (PENDING)
    // so a client retry, or the razorpay webhook's own signed
    // payment.captured delivery, can confirm it later.
    return {
      success: false,
      orderId: payment.orderId,
      error: "Could not verify payment with Razorpay. Please try again.",
    };
  }

  const capturedAmountPaise = Number(razorpayPayment.amount);
  const expectedAmountPaise = toPaise(Number(payment.amount));
  const isCaptured = razorpayPayment.status === "captured";
  const amountMatches = capturedAmountPaise === expectedAmountPaise;

  if (!isCaptured || !amountMatches) {
    await prisma.payment.update({
      where: { id: payment.id },
      data: {
        status: "FAILED",
        razorpayPaymentId: data.razorpayPaymentId,
      },
    });

    await releaseOrderInventory(payment.orderId);

    return {
      success: false,
      orderId: payment.orderId,
      error: "Payment could not be confirmed",
    };
  }

  await prisma.$transaction([
    prisma.payment.update({
      where: { id: payment.id },
      data: {
        status: "CAPTURED",
        razorpayPaymentId: data.razorpayPaymentId,
        razorpaySignature: data.razorpaySignature,
      },
    }),
    prisma.order.update({
      where: { id: payment.orderId },
      data: { status: "CONFIRMED" },
    }),
  ]);

  // Idempotent — the razorpay webhook's payment.captured handler can also
  // fire for this same payment; only the first to see inventoryStatus
  // "RESERVED" decrements `reserved`.
  await captureOrderInventory(payment.orderId);
  // Idempotent too: only deliveries still AWAITING_PAYMENT are offered.
  await offerDeliveries(payment.orderId);

  await createNotification({
    userId: payment.order.userId,
    type: "PAYMENT",
    title: `Payment received for ${payment.order.orderNumber}`,
    message: `₹${Number(payment.order.total).toLocaleString("en-IN")} confirmed. We're preparing your order.`,
    link: `/account/orders/${payment.orderId}`,
  });

  invalidateOrders(payment.orderId);

  return { success: true, orderId: payment.orderId };
}

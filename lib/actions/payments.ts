"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { createOrder } from "@/lib/actions/orders";
import { cashfreeMode, cashfreeOrderPaid, createCashfreeOrder } from "@/lib/cashfree";
import { toPaise } from "@/lib/commerce";
import { RESERVATION_TIMEOUT_MINUTES } from "@/lib/constants";
import { captureOrderInventory } from "@/lib/inventory-reservation";
import { offerDeliveries } from "@/lib/deliveries";
import { announceConfirmedOrder, confirmCheckoutPayment } from "@/lib/confirm-payment";
import { createNotification } from "@/lib/notify";
import { invalidateOrders } from "@/lib/cache/invalidate";
import { parseCheckoutInput, parseVerifyPayment } from "@/lib/validation/checkout";
import { UserError } from "@/lib/user-error";

/**
 * Why the order couldn't be placed, in words for the customer. Returned, not
 * thrown: a thrown message is replaced by a generic one in production, and
 * "your total changed" or "the Areca just sold out" is the whole point.
 */
export type PaymentInitFailure = { error: string; priceChanged?: boolean };

export interface PaymentInitResult {
  /** True when nothing is charged online now: a gift card covered the
   *  whole bill, or the customer chose cash on delivery. */
  fullySettled?: boolean;
  orderId: string;
  paymentId: string;
  /** Opens Cashfree's checkout for this order. Empty when fullySettled. */
  paymentSessionId: string;
  /** Which Cashfree environment the browser SDK must use. */
  mode: "sandbox" | "production";
  amount: number;
  currency: string;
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
  if (!session?.user?.id) throw new UserError("Not authenticated");
  const data = parseCheckoutInput(raw);
  const cod = data.paymentMethod === "COD";

  let order: Awaited<ReturnType<typeof createOrder>>;
  try {
    order = await createOrder({
      addressId: data.addressId,
      ...(data.couponCode ? { couponCode: data.couponCode } : {}),
      ...(data.redeemPoints ? { redeemPoints: data.redeemPoints } : {}),
      ...(data.giftCardCode ? { giftCardCode: data.giftCardCode } : {}),
      ...(data.expectedTotal !== undefined ? { expectedTotal: data.expectedTotal } : {}),
      ...(cod ? { paymentMethod: "COD" as const } : {}),
    });
  } catch (error) {
    // Only our own messages are for the customer; a database or library
    // error stays a generic failure.
    if (!(error instanceof UserError)) throw error;
    const priceChanged = error.message.startsWith("PRICE_CHANGED: ");
    return { error: error.message.replace(/^PRICE_CHANGED: /, ""), priceChanged };
  }

  // What Cashfree is actually asked for: the total, less anything already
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
    await announceConfirmedOrder(order.id);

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
      paymentSessionId: "",
      mode: cashfreeMode(),
      amount: 0,
      currency: "INR",
      orderNumber: order.orderNumber,
      fullySettled: true,
    };
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { name: true, email: true, phone: true },
  });
  const address = await prisma.address.findUnique({
    where: { id: data.addressId },
    select: { phone: true },
  });

  // Ours, so it is unique per order and readable in the Cashfree dashboard.
  const gatewayOrderId = `pn_${order.id}`;
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "";
  const cfOrder = await createCashfreeOrder({
    orderId: gatewayOrderId,
    amountPaise,
    customer: { id: session.user.id, phone: address?.phone || user?.phone, name: user?.name, email: user?.email },
    note: `Peace Nursery order ${order.orderNumber}`,
    // A method that leaves the page comes back here; the webhook confirms it.
    returnUrl: `${site}/order-confirmation/${order.id}`,
    // Closes just after the reservation sweep would cancel the order; money
    // that lands in that last minute is refunded (lib/confirm-payment.ts).
    expiresAt: new Date(Date.now() + (RESERVATION_TIMEOUT_MINUTES + 1) * 60_000),
  });

  const payment = await prisma.payment.create({
    data: {
      orderId: order.id,
      gatewayOrderId,
      // What was charged, which is not the order total when a gift card paid
      // part of it. verifyPayment compares Cashfree's paid amount against
      // THIS, not against order.total.
      amount: amountPaise / 100,
      currency: "INR",
      status: "PENDING",
    },
  });

  return {
    orderId: order.id,
    paymentId: payment.id,
    paymentSessionId: cfOrder.payment_session_id,
    mode: cashfreeMode(),
    amount: amountPaise,
    currency: "INR",
    orderNumber: order.orderNumber,
  };
}

/**
 * After the Cashfree window closes: is this order paid? The browser only
 * says which order; whether it was paid, and how much, is asked of Cashfree
 * here. The webhook does the same, so whichever arrives first confirms the
 * order and the other is a no-op.
 */
export async function verifyPayment(raw: { orderId: string }): Promise<{ success: boolean; orderId: string; error?: string }> {
  const session = await auth();
  if (!session?.user?.id) throw new UserError("Not authenticated");
  const data = parseVerifyPayment(raw);

  const payment = await prisma.payment.findFirst({
    where: { orderId: data.orderId, gatewayOrderId: { not: null } },
    include: { order: true },
    orderBy: { createdAt: "desc" },
  });
  if (!payment?.gatewayOrderId) throw new UserError("Payment record not found");

  // Only the customer who placed the order can ask.
  if (payment.order.userId !== session.user.id) {
    throw new UserError("Not authorized to verify this payment");
  }

  // Idempotent: already confirmed by a previous call or the webhook.
  if (payment.status === "CAPTURED") {
    return { success: true, orderId: payment.orderId };
  }

  // Money: Cashfree reports rupees; payment.amount holds what we asked for
  // (in rupees). Both go to integer paise before comparing. Compared against
  // payment.amount, NOT order.total: a part-gift-card order charges less.
  let result: Awaited<ReturnType<typeof cashfreeOrderPaid>>;
  try {
    result = await cashfreeOrderPaid(payment.gatewayOrderId, toPaise(Number(payment.amount)));
  } catch {
    // Cashfree couldn't be asked (network, timeout). Don't confirm on the
    // browser's word: leave it PENDING for a retry or the signed webhook.
    return {
      success: false,
      orderId: payment.orderId,
      error: "Could not confirm the payment with Cashfree. Please try again.",
    };
  }

  if (!result.paid) {
    // Not paid (closed the window, or every attempt failed). The Cashfree
    // order stays open for another try; an order never paid is cancelled and
    // its stock released by sweepStaleReservations.
    return { success: false, orderId: payment.orderId, error: "Payment not completed" };
  }

  const outcome = await confirmCheckoutPayment(payment, {
    cfPaymentId: String(result.payment.cf_payment_id),
    method: result.payment.payment_group ?? null,
  });
  if (outcome === "late") {
    invalidateOrders(payment.orderId);
    return { success: false, orderId: payment.orderId, error: "This order had already closed, so your payment is being refunded." };
  }
  if (outcome === "already") {
    // Captured by the webhook first — or long since refunded or cancelled.
    const closed = ["CANCELLED", "REFUNDED"].includes(payment.order.status);
    return closed ? { success: false, orderId: payment.orderId, error: "This order is closed." } : { success: true, orderId: payment.orderId };
  }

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

import "server-only";
import { prisma } from "@/lib/prisma";
import { toPaise } from "@/lib/commerce/money";
import { captureOrderInventory } from "@/lib/inventory-reservation";
import { offerDeliveries } from "@/lib/deliveries";
import { issueRefund } from "@/lib/refunds";
import { cashfreeMode, createCashfreeOrder, terminateCashfreeOrder } from "@/lib/cashfree";
import { RESERVATION_TIMEOUT_MINUTES, SITE_URL } from "@/lib/constants";
import { sendOrderConfirmationEmail } from "@/lib/email";
import { orderSteps } from "@/lib/order-glance";

export type ConfirmOutcome = "confirmed" | "already" | "late";

/**
 * Cashfree says a checkout payment is paid: record it and, only if the order
 * is still waiting for it, confirm the order. Shared by the webhook and
 * verifyPayment so both obey the same two guards:
 *
 * - The payment moves to CAPTURED only from PENDING/FAILED, so a replayed
 *   webhook or a verify call on a refunded order changes nothing ("already").
 * - The order moves to CONFIRMED only from PENDING. Money that lands after
 *   the reservation sweep (or the customer) cancelled the order is refunded
 *   in full instead of shipping nothing and keeping it ("late").
 *
 * The order's status is the lock: the sweep cancels with the same
 * conditional update, so exactly one of them wins.
 */
export async function confirmCheckoutPayment(
  payment: { id: string; orderId: string; amount: unknown },
  paid: { cfPaymentId: string; method: string | null }
): Promise<ConfirmOutcome> {
  const outcome = await prisma.$transaction(async (tx): Promise<ConfirmOutcome> => {
    const pay = await tx.payment.updateMany({
      where: { id: payment.id, status: { in: ["PENDING", "FAILED"] } },
      data: { status: "CAPTURED", gatewayPaymentId: paid.cfPaymentId, method: paid.method },
    });
    if (pay.count === 0) return "already";
    const order = await tx.order.updateMany({
      where: { id: payment.orderId, status: "PENDING" },
      data: { status: "CONFIRMED" },
    });
    if (order.count === 0) return "late";
    await tx.orderStatusEvent.create({ data: { orderId: payment.orderId, status: "CONFIRMED" } });
    return "confirmed";
  });

  if (outcome === "late") {
    await issueRefund({
      orderId: payment.orderId,
      amountPaise: toPaise(Number(payment.amount)),
      reason: "Paid after the order had already closed",
    });
    return outcome;
  }
  // Both idempotent: only a RESERVED order is captured, and only deliveries
  // still AWAITING_PAYMENT are offered — a no-op for a cancelled order.
  await captureOrderInventory(payment.orderId);
  await offerDeliveries(payment.orderId);
  if (outcome === "confirmed") await announceConfirmedOrder(payment.orderId);
  return outcome;
}

/**
 * The order-confirmation email, sent once the order is confirmed (paid, or
 * cash on delivery) — never for an order that may still go unpaid.
 * sendOrderConfirmationEmail never throws, so mail can't undo an order.
 */
export async function announceConfirmedOrder(orderId: string): Promise<void> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      items: { include: { variant: { select: { product: { select: { media: { where: { isPrimary: true }, take: 1, select: { url: true } } } } } } } },
      user: { select: { email: true, name: true } },
      address: true,
      payments: { where: { method: "COD", status: "PENDING" }, select: { amount: true } },
      deliveries: { select: { mode: true, outlet: { select: { name: true } } } },
    },
  });
  if (!order?.user.email) return;
  const pickup = order.deliveries.find((d) => d.mode === "PICKUP");
  await sendOrderConfirmationEmail({
    to: order.user.email,
    customerName: order.user.name,
    orderNumber: order.orderNumber,
    orderId: order.id,
    subtotal: Number(order.subtotal),
    discounts: [
      { label: "Offer applied", amount: Number(order.promotionDiscount) },
      { label: order.couponCode ? `Coupon ${order.couponCode}` : "Coupon", amount: Number(order.couponDiscount) },
      { label: "Peace Points", amount: Number(order.pointsDiscount) },
    ].filter((d) => d.amount > 0),
    deliveryFee: Number(order.deliveryFee),
    tax: Number(order.tax),
    total: Number(order.total),
    giftCard: Number(order.giftCardAmount),
    cashDue: order.payments.reduce((sum, p) => sum + Number(p.amount), 0),
    pickupAt: pickup && (pickup.outlet?.name ?? "the shop"),
    address: pickup || !order.address ? null : {
      name: order.address.name,
      lines: [
        [order.address.addressLine1, order.address.addressLine2].filter(Boolean).join(", "),
        `${order.address.city}, ${order.address.state} ${order.address.pincode}`,
      ],
    },
    steps: orderSteps(order),
    items: order.items.map((item) => {
      const url = item.variant.product.media[0]?.url;
      return {
        name: item.name,
        quantity: item.quantity,
        lineTotal: Number(item.effectivePrice) * item.quantity,
        // A mail app has no site to resolve a relative address against.
        image: url && new URL(url, SITE_URL).href,
      };
    }),
  });
}

/**
 * An order closed before it was paid: shut its Cashfree checkout so a late
 * attempt can't take money (confirmCheckoutPayment still refunds one that
 * slips through). Best effort — Cashfree refuses to terminate an order that
 * is already paid or expired, and that's fine.
 */
export async function closeUnpaidCheckout(orderId: string): Promise<void> {
  const open = await prisma.payment.findMany({
    where: { orderId, status: { in: ["PENDING", "FAILED"] }, gatewayOrderId: { not: null } },
    select: { gatewayOrderId: true },
  });
  for (const p of open) {
    await terminateCashfreeOrder(p.gatewayOrderId!).catch(() => {});
  }
}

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

/** Ask Cashfree for a checkout for an unpaid order, and record what it will charge. */
export async function openCheckout(
  order: { id: string; orderNumber: string },
  amountPaise: number,
  userId: string,
  phone?: string | null
): Promise<PaymentInitResult> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { name: true, email: true, phone: true },
  });

  // Ours, so it is unique per order and readable in the Cashfree dashboard.
  const gatewayOrderId = `pn_${order.id}`;
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "";
  const cfOrder = await createCashfreeOrder({
    orderId: gatewayOrderId,
    amountPaise,
    customer: { id: userId, phone: phone || user?.phone, name: user?.name, email: user?.email },
    note: `Peace Nursery order ${order.orderNumber}`,
    // A method that leaves the page comes back here; the webhook confirms it.
    returnUrl: `${site}/order-confirmation/${order.id}`,
    // Closes just after the reservation sweep would cancel the order; money
    // that lands in that last minute is refunded (confirmCheckoutPayment).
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

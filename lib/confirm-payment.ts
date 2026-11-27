import "server-only";
import { prisma } from "@/lib/prisma";
import { toPaise } from "@/lib/commerce/money";
import { captureOrderInventory } from "@/lib/inventory-reservation";
import { offerDeliveries } from "@/lib/deliveries";
import { issueRefund } from "@/lib/refunds";
import { terminateCashfreeOrder } from "@/lib/cashfree";
import { sendOrderConfirmationEmail } from "@/lib/email";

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
    include: { items: true, user: { select: { email: true, name: true } } },
  });
  if (!order?.user.email) return;
  await sendOrderConfirmationEmail({
    to: order.user.email,
    customerName: order.user.name,
    orderNumber: order.orderNumber,
    orderId: order.id,
    total: Number(order.total),
    deliveryFee: Number(order.deliveryFee),
    discount: Number(order.promotionDiscount) + Number(order.couponDiscount),
    items: order.items.map((item) => ({
      name: item.name,
      variantName: item.sku,
      quantity: item.quantity,
      lineTotal: Number(item.total),
    })),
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

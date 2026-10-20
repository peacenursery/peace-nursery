import "server-only";
import { prisma } from "@/lib/prisma";
import { ORDER_STATUSES } from "@/lib/constants";
import { recordAudit } from "@/lib/audit";
import { createNotification } from "@/lib/notify";
import { sendOrderStatusEmail } from "@/lib/email";
import { invalidateOrders } from "@/lib/cache/invalidate";
import { awardPointsForOrder, reversePointsForOrder } from "@/lib/loyalty";
import { refundGiftCardForOrder } from "@/lib/gift-cards";

/** Customer-facing wording for order states, so a notification reads like a
 *  sentence rather than an enum. */
const ORDER_STATUS_LABELS: Record<string, string> = {
  PENDING: "awaiting payment",
  CONFIRMED: "confirmed",
  PROCESSING: "being prepared",
  PACKED: "packed and ready",
  OUT_FOR_DELIVERY: "on its way",
  DELIVERED: "delivered",
  CANCELLED: "cancelled",
  REFUNDED: "refunded",
};

/** Sentence fragments completing "order PN1234 …" in the status email. */
const ORDER_STATUS_MESSAGES: Record<string, string> = {
  CONFIRMED: "is confirmed and we're getting it ready.",
  PROCESSING: "is being prepared for dispatch.",
  PACKED: "is packed and waiting to go out.",
  OUT_FOR_DELIVERY: "is on its way to you.",
  DELIVERED: "has been delivered. We hope it settles in well.",
  CANCELLED: "has been cancelled. Any payment will be refunded.",
  REFUNDED: "has been refunded.",
};

/**
 * Move an order to a status, with everything that hangs off the move: the
 * timeline event, points on delivery, reversals on refund, the audit row and
 * the customer's notification and email.
 *
 * Not a server action — callers guard first. The admin's status dropdown
 * and the delivery lifecycle (which derives the order's status from its
 * deliveries) both come through here, so the customer is told the same way
 * whoever moved it. A move to the status it already has does nothing.
 */
export async function applyOrderStatus(orderId: string, nextStatus: string) {
  const previous = await prisma.order.findUnique({
    where: { id: orderId },
    select: { status: true, deliveredAt: true },
  });
  if (!previous) throw new Error("Order not found");

  const order = await prisma.order.update({
    where: { id: orderId },
    data: {
      status: nextStatus,
      // Stamp once. Re-entering DELIVERED (an operator correcting a status
      // back and forth) must not move the delivery time.
      ...(nextStatus === ORDER_STATUSES.DELIVERED && !previous.deliveredAt
        ? { deliveredAt: new Date() }
        : {}),
      ...(nextStatus === ORDER_STATUSES.CANCELLED ? { cancelledAt: new Date() } : {}),
      // Append-only history, which is what puts a real time beside each step
      // of the customer's tracking timeline.
      ...(previous.status !== nextStatus ? { statusEvents: { create: { status: nextStatus } } } : {}),
    },
  });
  if (previous.status === nextStatus) return order;

  // Points are earned on delivery, not on payment: a refunded or undelivered
  // order should never have paid out. awardPointsForOrder is idempotent
  // through a unique (orderId, reason) constraint.
  if (nextStatus === ORDER_STATUSES.DELIVERED) {
    await awardPointsForOrder(order.id);
    // Cash on delivery: the rider collected it at the door.
    await prisma.payment.updateMany({
      where: { orderId: order.id, method: "COD", status: "PENDING" },
      data: { status: "CAPTURED" },
    });
  }
  // A refund takes back what the order earned and returns what it spent.
  // Gift-card value goes back on the card, not to the payment method.
  if (nextStatus === ORDER_STATUSES.REFUNDED) {
    await reversePointsForOrder(order.id);
    await refundGiftCardForOrder(order.id);
  }

  await recordAudit({
    action: "STATUS_CHANGED",
    resource: "order",
    resourceId: order.id,
    oldData: { status: previous.status },
    newData: { status: nextStatus },
  });

  const statusLabel = ORDER_STATUS_LABELS[nextStatus] ?? nextStatus.toLowerCase();
  await createNotification({
    userId: order.userId,
    type: "ORDER_UPDATE",
    title: `Order ${order.orderNumber} is ${statusLabel}`,
    message: `We'll keep you posted as it moves along.`,
    link: `/account/orders/${order.id}`,
  });

  const recipient = await prisma.user.findUnique({
    where: { id: order.userId },
    select: { email: true, name: true },
  });
  if (recipient?.email) {
    await sendOrderStatusEmail({
      to: recipient.email,
      customerName: recipient.name,
      orderNumber: order.orderNumber,
      orderId: order.id,
      statusLabel,
      message: ORDER_STATUS_MESSAGES[nextStatus] ?? `is now ${statusLabel}.`,
    });
  }

  invalidateOrders(orderId);
  return order;
}

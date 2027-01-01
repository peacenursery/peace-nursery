import "server-only";
import { prisma } from "@/lib/prisma";
import { ORDER_STATUSES } from "@/lib/constants";
import { recordAudit } from "@/lib/audit";
import { createNotification } from "@/lib/notify";
import { sendOrderStatusEmail } from "@/lib/email";
import { orderSteps } from "@/lib/order-glance";
import { invalidateOrders } from "@/lib/cache/invalidate";
import { awardPointsForOrder, reversePointsForOrder } from "@/lib/loyalty";
import { refundGiftCardForOrder } from "@/lib/gift-cards";
import { UserError } from "@/lib/user-error";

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

/** A pickup never travels: what differs from the wording above and below. */
const PICKUP_WORDING: Record<string, { label: string; message: string }> = {
  CONFIRMED: { label: "paid", message: "is paid. Show your 4-digit code at the counter to collect it." },
  PROCESSING: { label: "being packed", message: "is being packed at the shop." },
  PACKED: { label: "ready to collect", message: "is ready. Show your 4-digit code at the counter to collect it." },
  DELIVERED: { label: "collected", message: "has been collected. We hope it settles in well." },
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
 * Give back everything an order that will never be delivered consumed:
 * points (net of any earned), gift-card spend, and its coupon uses, so an
 * abandoned or cancelled order can't burn a limited coupon. Idempotent:
 * the first two are keyed per order, and redemptions are deleted before
 * their count is returned, so a second call finds nothing to undo.
 */
export async function releaseOrderBenefits(orderId: string): Promise<void> {
  await reversePointsForOrder(orderId);
  await refundGiftCardForOrder(orderId);
  // The card got its money back just now, so the "return it to the card by
  // hand" refunds written while the deliveries were cancelled are done.
  await prisma.refund.updateMany({
    where: { orderId, status: "FAILED", error: { startsWith: "Paid by gift card" } },
    data: { status: "NONE_DUE", error: "Returned to the gift card automatically" },
  });
  await prisma.$transaction(async (tx) => {
    const redemptions = await tx.couponRedemption.findMany({
      where: { orderId },
      select: { id: true, couponCode: { select: { ruleId: true } } },
    });
    if (redemptions.length === 0) return;
    const gone = await tx.couponRedemption.deleteMany({ where: { id: { in: redemptions.map((r) => r.id) } } });
    if (gone.count !== redemptions.length) return; // a concurrent call took them
    for (const r of redemptions) {
      await tx.commerceRule.updateMany({
        where: { id: r.couponCode.ruleId, usedCount: { gt: 0 } },
        data: { usedCount: { decrement: 1 } },
      });
    }
  });
}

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
    select: { status: true, deliveredAt: true, deliveries: { select: { mode: true } } },
  });
  if (!previous) throw new UserError("Order not found");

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
  // A refund or cancellation takes back what the order earned and returns
  // what it spent: points, gift-card value (to the card) and coupon uses.
  if (nextStatus === ORDER_STATUSES.REFUNDED || nextStatus === ORDER_STATUSES.CANCELLED) {
    await releaseOrderBenefits(order.id);
  }

  await recordAudit({
    action: "STATUS_CHANGED",
    resource: "order",
    resourceId: order.id,
    oldData: { status: previous.status },
    newData: { status: nextStatus },
  });

  const pickup = previous.deliveries.some((d) => d.mode === "PICKUP") ? PICKUP_WORDING[nextStatus] : undefined;
  const statusLabel = pickup?.label ?? ORDER_STATUS_LABELS[nextStatus] ?? nextStatus.toLowerCase();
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
      message: pickup?.message ?? ORDER_STATUS_MESSAGES[nextStatus] ?? `is now ${statusLabel}.`,
      steps: orderSteps({ status: nextStatus, deliveries: previous.deliveries }),
    });
  }

  invalidateOrders(orderId);
  return order;
}

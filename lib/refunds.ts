import "server-only";
import { prisma } from "@/lib/prisma";
import { CashfreeError, refundCashfreeOrder } from "@/lib/cashfree";
import { toPaise } from "@/lib/commerce/money";

/**
 * What a set of order lines is worth to the customer, in paise: each line's
 * share of what was actually paid for goods (the order total less delivery).
 * A shop's own coupon belongs to its lines alone, so it comes off them first;
 * cart-wide promotions, Peace Nursery's coupon and points are then shared by
 * every line in proportion, rather than all landing on whichever line is
 * refunded first.
 */
export function linesValuePaise(
  order: { total: unknown; deliveryFee: unknown },
  allLines: Array<{ id: string; total: unknown; outletDiscount?: unknown }>,
  lineIds: string[]
): number {
  const goodsPaid = toPaise(Number(order.total)) - toPaise(Number(order.deliveryFee));
  const net = (l: { total: unknown; outletDiscount?: unknown }) =>
    Math.max(0, toPaise(Number(l.total)) - toPaise(Number(l.outletDiscount ?? 0)));
  const all = allLines.reduce((sum, l) => sum + net(l), 0);
  if (all <= 0 || goodsPaid <= 0) return 0;
  const these = allLines.filter((l) => lineIds.includes(l.id)).reduce((sum, l) => sum + net(l), 0);
  return Math.round((these / all) * goodsPaid);
}

/**
 * Give money back for part or all of an order.
 *
 * The Refund row is written first and the gateway asked second, so a failed
 * call leaves a FAILED row an operator can see and settle by hand instead of
 * a refund nobody remembers was owed. Capped at what is still refundable
 * online. Cash on delivery not yet collected is reduced instead — the rider
 * simply collects less.
 *
 * ponytail: a gift-card-paid share is not put back on the card line by line
 * (one REFUND per card per order, see GiftCardTransaction); it is recorded
 * FAILED for an operator. A fully cancelled order still returns the whole
 * card through the REFUNDED transition.
 */
export async function issueRefund(input: {
  orderId: string;
  deliveryId?: string;
  amountPaise: number;
  reason: string;
}) {
  if (input.amountPaise <= 0) return null;
  const base = {
    orderId: input.orderId,
    deliveryId: input.deliveryId,
    amount: input.amountPaise / 100,
    reason: input.reason,
  };

  const payments = await prisma.payment.findMany({ where: { orderId: input.orderId } });
  const cod = payments.find((p) => p.method === "COD" && p.status === "PENDING");
  if (cod) {
    const due = Math.max(0, toPaise(Number(cod.amount)) - input.amountPaise);
    await prisma.payment.update({ where: { id: cod.id }, data: { amount: due / 100 } });
    return prisma.refund.create({ data: { ...base, status: "NONE_DUE" } });
  }

  // Cash on delivery already collected: UPI at the door went through
  // Cashfree and goes back the same way; notes in hand go back by hand.
  if (payments.some((p) => p.method === "COD")) {
    const collected = await prisma.cashCollection.findMany({
      where: { delivery: { orderId: input.orderId } },
      select: { mode: true, gatewayOrderId: true, amount: true },
    });
    const upi = collected.find((c) => c.mode === "UPI" && c.gatewayOrderId);
    if (!upi) {
      return prisma.refund.create({
        data: { ...base, status: "FAILED", error: "Paid in cash at the door — pay it back by UPI or bank transfer by hand" },
      });
    }
    return gatewayRefund(input.orderId, upi.gatewayOrderId!, toPaise(Number(upi.amount)), base);
  }

  const online = payments.find(
    (p) => p.gatewayOrderId && ["CAPTURED", "PARTIALLY_REFUNDED"].includes(p.status)
  );
  if (!online?.gatewayOrderId) {
    const paidByCard = payments.some((p) => p.method === "GIFT_CARD");
    return prisma.refund.create({
      data: paidByCard
        ? { ...base, status: "FAILED", error: "Paid by gift card — return it to the card by hand" }
        : { ...base, status: "NONE_DUE" },
    });
  }

  return gatewayRefund(input.orderId, online.gatewayOrderId, toPaise(Number(online.amount)), base);
}

/**
 * Refund through Cashfree, against the Cashfree order that took the money,
 * capped at what's left of it after earlier refunds.
 */
async function gatewayRefund(
  orderId: string,
  gatewayOrderId: string,
  paidPaise: number,
  base: { orderId: string; deliveryId?: string; amount: number; reason: string }
) {
  const input = { amountPaise: Math.round(base.amount * 100), reason: base.reason };
  const already = await prisma.refund.aggregate({
    where: { orderId, status: { in: ["PENDING", "PROCESSED"] } },
    _sum: { amount: true },
  });
  const refundable = paidPaise - toPaise(Number(already._sum.amount ?? 0));
  const amountPaise = Math.min(input.amountPaise, Math.max(0, refundable));
  if (amountPaise <= 0) return prisma.refund.create({ data: { ...base, status: "NONE_DUE" } });

  const refund = await prisma.refund.create({
    data: { ...base, amount: amountPaise / 100, status: "PENDING" },
  });
  try {
    // Our row's id is Cashfree's refund_id: a retry can't refund twice.
    const result = await refundCashfreeOrder(gatewayOrderId, {
      refundId: refund.id,
      amountPaise,
      note: input.reason,
    });
    return prisma.refund.update({
      where: { id: refund.id },
      data: { status: "PROCESSED", gatewayRefundId: String(result.cf_refund_id) },
    });
  } catch (error) {
    const message =
      error instanceof CashfreeError || error instanceof Error ? error.message : "Gateway refused the refund";
    console.error("[refunds] gateway refund failed", refund.id, message);
    return prisma.refund.update({
      where: { id: refund.id },
      data: { status: "FAILED", error: message.slice(0, 500) },
    });
  }
}

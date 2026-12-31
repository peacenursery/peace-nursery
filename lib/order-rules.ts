import "server-only";
import { prisma } from "@/lib/prisma";
import { MAX_OPEN_UNPAID_ORDERS, ORDER_RATE_LIMIT, ORDER_STATUSES } from "@/lib/constants";
import { rateLimit, userKey } from "@/lib/rate-limit";
import { UserError } from "@/lib/user-error";

export function generateOrderNumber(): string {
  const prefix = "PN";
  const timestamp = Date.now().toString(36).toUpperCase();
  const random = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `${prefix}${timestamp}${random}`;
}

/**
 * Each attempt holds stock for RESERVATION_TIMEOUT_MINUTES and a cash order
 * goes straight to a nursery, so placing orders is throttled per account and
 * open unpaid / cash orders are capped. Online and in-shop orders share it.
 */
export async function refuseTooManyOrders(userId: string) {
  if (!rateLimit(`createOrder:${userKey(userId)}`, ORDER_RATE_LIMIT, 10 * 60_000)) {
    throw new UserError("Too many orders in a short time. Please wait a few minutes and try again.");
  }
  const openOrders = await prisma.order.count({
    where: {
      userId,
      OR: [
        { status: ORDER_STATUSES.PENDING },
        { status: { notIn: [ORDER_STATUSES.DELIVERED, ORDER_STATUSES.CANCELLED, ORDER_STATUSES.REFUNDED] }, payments: { some: { method: "COD", status: "PENDING" } } },
      ],
    },
  });
  if (openOrders >= MAX_OPEN_UNPAID_ORDERS) {
    throw new UserError(`You already have ${openOrders} orders waiting for payment or cash on delivery. Pay for or cancel one first.`);
  }
}

import "server-only";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { CashfreeError, refundCashfreeOrder } from "@/lib/cashfree";
import { toPaise } from "@/lib/commerce/money";

const p = (x: unknown) => toPaise(Number(x ?? 0));

type Line = { id: string; total: unknown; outletDiscount?: unknown; shopCouponDiscount?: unknown };

/**
 * What a set of order lines is worth to the customer, in paise: each line's
 * share of what was actually paid for goods (the order total less delivery).
 * A shop's own coupon belongs to its lines alone, so it comes off them first;
 * cart-wide promotions, Peace Nursery's coupon and points are then shared by
 * every line in proportion, rather than all landing on whichever line is
 * refunded first.
 *
 * The shop coupon is the customer's side of it (shopCouponDiscount), which
 * stays put when a line moves outlet; outletDiscount (who funds it) is reset
 * then. Callers that only select outletDiscount get the old reading.
 */
export function linesValuePaise(order: { total: unknown; deliveryFee: unknown }, allLines: Line[], lineIds: string[]): number {
  const goodsPaid = p(order.total) - p(order.deliveryFee);
  const net = (l: Line) => Math.max(0, p(l.total) - p(l.shopCouponDiscount ?? l.outletDiscount));
  const all = allLines.reduce((sum, l) => sum + net(l), 0);
  if (all <= 0 || goodsPaid <= 0) return 0;
  const these = allLines.filter((l) => lineIds.includes(l.id)).reduce((sum, l) => sum + net(l), 0);
  return Math.round((these / all) * goodsPaid);
}

/** A coupon rule's minimum spend in paise (cart.subtotal ≥ n), or null. */
export function couponMinPaise(conditions: unknown): number | null {
  const rules = (conditions as { rules?: Array<{ field?: string; operator?: string; value?: unknown }> } | null)?.rules;
  const min = rules?.find((r) => r.field === "cart.subtotal" && r.operator === "GREATER_THAN_OR_EQUAL")?.value;
  return typeof min === "number" && min > 0 ? min : null;
}

/**
 * Coupon discount the customer no longer has a right to: for each coupon
 * whose minimum what's left of the order (`basePaise`) no longer meets, its
 * discount on the lines still live.
 */
export function couponClawbackTarget(coupons: Array<{ minPaise: number; basePaise: number; discountPaise: number }>) {
  return coupons.reduce((sum, c) => sum + (c.basePaise < c.minPaise ? c.discountPaise : 0), 0);
}

/**
 * What to take off this refund (+) or add to it (−) so the total taken back
 * on the order matches the target: never more than the refund itself; what's
 * left over is taken from the next one. Lines that were clawed back and then
 * go too get their clawed share back.
 */
export function clawbackPaise(refundPaise: number, targetPaise: number, clawedPaise: number) {
  return Math.min(refundPaise, targetPaise - clawedPaise);
}

/**
 * A refund on a cash-on-delivery order, in paise:
 * - `waive`: this delivery's cash isn't collected yet, so the rider simply
 *   collects less (never more than is still to collect on the order);
 * - `gateway`: collected by UPI at the door, so it goes back through Cashfree
 *   (up to what's still refundable there);
 * - `manual`: collected as notes, or more than the gateway can return — staff
 *   pay it back by hand. Nothing is ever dropped.
 */
export function planCodRefund(i: {
  amountPaise: number;
  /** Cash still to collect on the order; 0 when this delivery's was collected. */
  uncollectedPaise: number;
  /** The collection the money came in by: this delivery's, else the order's. */
  collection: { online: boolean } | null;
  refundablePaise: number;
}) {
  const waive = Math.min(i.amountPaise, Math.max(0, i.uncollectedPaise));
  const owed = i.amountPaise - waive;
  const gateway = i.collection?.online ? Math.min(owed, Math.max(0, i.refundablePaise)) : 0;
  // Nothing collected on the order at all: nothing to give back.
  return { waive, gateway, manual: i.collection ? owed - gateway : 0 };
}

/** Coupon discount the order should have taken back by now, in paise. */
async function couponTargetPaise(tx: Prisma.TransactionClient, orderId: string) {
  const order = await tx.order.findUniqueOrThrow({
    where: { id: orderId },
    select: {
      couponCode: true,
      shopCouponCodes: true,
      couponDiscount: true,
      items: { where: { replacesItemId: null }, select: { total: true, shopCouponDiscount: true, cancelledAt: true } },
    },
  });
  const codes = [...new Set([order.couponCode, ...order.shopCouponCodes].filter((c): c is string => !!c))];
  if (codes.length === 0) return 0;
  const found = await tx.couponCode.findMany({
    where: { code: { in: codes } },
    select: { rule: { select: { conditions: true, ownerOutletId: true } } },
  });
  const live = order.items.filter((i) => !i.cancelledAt);
  const sum = <T>(xs: T[], f: (x: T) => number) => xs.reduce((s, x) => s + f(x), 0);
  const net = (i: (typeof live)[number]) => p(i.total) - p(i.shopCouponDiscount);

  const coupons = found.flatMap(({ rule }) => {
    const minPaise = couponMinPaise(rule.conditions);
    if (!minPaise) return [];
    if (rule.ownerOutletId) {
      // ponytail: lines don't record which shop's coupon they carry, so with
      // two shop coupons on one order neither is clawed back. Store the code
      // per line if that ever matters.
      if (order.shopCouponCodes.length !== 1) return [];
      const lines = live.filter((i) => p(i.shopCouponDiscount) > 0);
      return [{ minPaise, basePaise: sum(lines, (i) => p(i.total)), discountPaise: sum(lines, (i) => p(i.shopCouponDiscount)) }];
    }
    // Peace Nursery's coupon: checked on what shop coupons left, spread pro rata.
    const platform = Math.max(0, p(order.couponDiscount) - sum(order.items, (i) => p(i.shopCouponDiscount)));
    const all = sum(order.items, net);
    const left = sum(live, net);
    return [{ minPaise, basePaise: left, discountPaise: all > 0 ? Math.round((platform * left) / all) : 0 }];
  });
  return couponClawbackTarget(coupons);
}

const CASH_BY_HAND = "Paid in cash at the door — pay it back by UPI or bank transfer by hand";
const GIFT_CARD_BY_HAND = "Paid by gift card — return it to the card by hand";

/**
 * Give money back for part or all of an order.
 *
 * Under a lock on the order row, so two cancellations can't both spend what
 * is left to refund: the second waits and sees the first's rows. Refund rows
 * are written first and the gateway asked after, so a failed call leaves a
 * FAILED row an operator can see and settle by hand instead of a refund
 * nobody remembers was owed. FAILED is also how money owed back by hand
 * (notes at the door, a gift card) is shown to staff.
 *
 * When cancelling lines takes the order below a coupon's minimum, that
 * coupon's discount on the lines still live is taken off this refund
 * (Refund.couponClawback), and given back if those lines go too.
 *
 * Returns the row that matters most to the caller: one owed by hand if any,
 * else the gateway one, else the first.
 */
export async function issueRefund(input: { orderId: string; deliveryId?: string; amountPaise: number; reason: string }) {
  if (input.amountPaise <= 0) return null;
  const orderId = input.orderId;

  const plan = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
    const [payments, clawed, refunded, target] = await Promise.all([
      tx.payment.findMany({ where: { orderId } }),
      tx.refund.aggregate({ where: { orderId }, _sum: { couponClawback: true } }),
      tx.refund.aggregate({ where: { orderId, status: { in: ["PENDING", "PROCESSED"] } }, _sum: { amount: true } }),
      couponTargetPaise(tx, orderId),
    ]);
    const already = p(refunded._sum.amount);
    const claw = clawbackPaise(input.amountPaise, target, p(clawed._sum.couponClawback));
    const amount = input.amountPaise - claw;

    let gateway = 0;
    let gatewayOrderId: string | null = null;
    let manual = 0;
    let why = CASH_BY_HAND;

    if (payments.some((x) => x.method === "COD")) {
      const collections = await tx.cashCollection.findMany({
        where: { delivery: { orderId } },
        select: { deliveryId: true, amount: true, mode: true, gatewayOrderId: true },
      });
      const own = collections.find((c) => c.deliveryId === input.deliveryId);
      const upi = collections.filter((c) => c.mode === "UPI" && c.gatewayOrderId);
      const from = own ?? upi[0] ?? collections[0] ?? null;
      const cod = payments.find((x) => x.method === "COD" && x.status === "PENDING");
      const collected = collections.reduce((s, c) => s + p(c.amount), 0);
      const online = from?.mode === "UPI" && !!from.gatewayOrderId;
      const split = planCodRefund({
        amountPaise: amount,
        uncollectedPaise: own || !cod ? 0 : p(cod.amount) - collected,
        collection: from && { online },
        refundablePaise: online ? Math.min(p(from!.amount), upi.reduce((s, c) => s + p(c.amount), 0) - already) : 0,
      });
      ({ gateway, manual } = split);
      if (online) gatewayOrderId = from!.gatewayOrderId;
      if (cod && split.waive > 0) {
        await tx.payment.update({ where: { id: cod.id }, data: { amount: (p(cod.amount) - split.waive) / 100 } });
      }
    } else {
      const paid = payments.find((x) => x.gatewayOrderId && ["CAPTURED", "PARTIALLY_REFUNDED"].includes(x.status));
      if (paid?.gatewayOrderId) {
        gateway = Math.min(amount, Math.max(0, p(paid.amount) - already));
        gatewayOrderId = paid.gatewayOrderId;
      }
      // Past what came in online, a gift card paid the rest: by hand.
      if (payments.some((x) => x.method === "GIFT_CARD")) {
        manual = amount - gateway;
        why = GIFT_CARD_BY_HAND;
      }
    }

    // Waived cash, or nothing paid to give back: NONE_DUE. The coupon note
    // rides on the first row, and there's always one.
    const note = claw
      ? ` (${claw > 0 ? "less" : "plus"} ₹${Math.abs(claw) / 100} coupon: ${claw > 0 ? "what's left is below its minimum" : "given back"})`
      : "";
    const rows: Array<{ amount: number; status: string; error?: string }> = [];
    if (gateway > 0) rows.push({ amount: gateway, status: "PENDING" });
    if (manual > 0) rows.push({ amount: manual, status: "FAILED", error: why });
    const rest = amount - gateway - manual;
    if (rest > 0 || rows.length === 0) rows.push({ amount: Math.max(0, rest), status: "NONE_DUE" });

    const created = [];
    for (const [n, r] of rows.entries()) {
      created.push(
        await tx.refund.create({
          data: {
            orderId,
            deliveryId: input.deliveryId,
            reason: input.reason + (n === 0 ? note : ""),
            amount: r.amount / 100,
            status: r.status,
            error: r.error,
            couponClawback: n === 0 ? claw / 100 : 0,
          },
        })
      );
    }
    return { created, gatewayOrderId };
  });

  let pending = plan.created.find((r) => r.status === "PENDING");
  if (pending && plan.gatewayOrderId) pending = await sendToGateway(plan.gatewayOrderId, pending);
  return plan.created.find((r) => r.status === "FAILED") ?? pending ?? plan.created[0];
}

/** Ask Cashfree for a PENDING row's refund; the row's id is its refund_id, so a retry can't refund twice. */
async function sendToGateway(gatewayOrderId: string, refund: { id: string; amount: unknown; reason: string }) {
  try {
    const result = await refundCashfreeOrder(gatewayOrderId, {
      refundId: refund.id,
      amountPaise: p(refund.amount),
      note: refund.reason,
    });
    return prisma.refund.update({
      where: { id: refund.id },
      data: { status: "PROCESSED", gatewayRefundId: String(result.cf_refund_id) },
    });
  } catch (error) {
    const message = error instanceof CashfreeError || error instanceof Error ? error.message : "Gateway refused the refund";
    console.error("[refunds] gateway refund failed", refund.id, message);
    return prisma.refund.update({ where: { id: refund.id }, data: { status: "FAILED", error: message.slice(0, 500) } });
  }
}

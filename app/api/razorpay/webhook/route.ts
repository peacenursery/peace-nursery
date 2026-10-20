import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyWebhookSignature } from "@/lib/razorpay";
import { captureOrderInventory, releaseOrderInventory } from "@/lib/inventory-reservation";
import { toPaise, toRupees } from "@/lib/commerce/money";
import { rateLimit, clientKey } from "@/lib/rate-limit";
import { reversePointsForOrder } from "@/lib/loyalty";
import { refundGiftCardForOrder } from "@/lib/gift-cards";
import { cancelOrderDeliveries, offerDeliveries } from "@/lib/deliveries";

/**
 * Razorpay delivers a modest number of events; anything far above this is not
 * Razorpay. The signature check already rejects forgeries, but it costs an
 * HMAC per request — this caps how much CPU an unauthenticated caller can
 * make us spend before that check runs.
 */
const WEBHOOK_LIMIT = 120;
const WEBHOOK_WINDOW_MS = 60_000;

export async function POST(request: NextRequest) {
  if (!rateLimit(`razorpayWebhook:${await clientKey()}`, WEBHOOK_LIMIT, WEBHOOK_WINDOW_MS)) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const body = await request.text();
  const signature = request.headers.get("x-razorpay-signature");

  if (!signature) {
    return NextResponse.json({ error: "Missing signature" }, { status: 400 });
  }

  if (!verifyWebhookSignature(body, signature)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  let event: {
    event?: string;
    payload?: {
      payment?: { entity?: Record<string, unknown> };
      refund?: { entity?: Record<string, unknown> };
    };
  };
  try {
    event = JSON.parse(body);
  } catch {
    // Signature verification passed but the body isn't valid JSON — a
    // malformed request, not an auth failure. Must not 500 a payment
    // endpoint.
    return NextResponse.json({ error: "Malformed request body" }, { status: 400 });
  }

  const eventType = event.event as string;
  const payloadEntity = event.payload?.payment?.entity;

  if (!payloadEntity) {
    return NextResponse.json({ ok: true });
  }

  const razorpayOrderId = payloadEntity.order_id as string;
  const razorpayPaymentId = payloadEntity.id as string;
  const method = payloadEntity.method as string | undefined;

  const payment = await prisma.payment.findFirst({
    where: { razorpayOrderId },
  });

  if (!payment) {
    return NextResponse.json({ ok: true });
  }

  switch (eventType) {
    case "payment.captured": {
      if (payment.status !== "CAPTURED") {
        await prisma.$transaction([
          prisma.payment.update({
            where: { id: payment.id },
            data: {
              status: "CAPTURED",
              razorpayPaymentId,
              method,
            },
          }),
          prisma.order.update({
            where: { id: payment.orderId },
            data: { status: "CONFIRMED" },
          }),
        ]);
      }
      // Idempotent — captureOrderInventory only acts on an order whose
      // inventoryStatus is still "RESERVED", so a webhook delivery that
      // races (or duplicates) the client-side verifyPayment call is safe.
      await captureOrderInventory(payment.orderId);
      // Only deliveries still AWAITING_PAYMENT are offered, so a replayed
      // capture (or one racing verifyPayment) offers each outlet once.
      await offerDeliveries(payment.orderId);
      break;
    }

    case "payment.failed": {
      const [, cancelled] = await prisma.$transaction([
        prisma.payment.update({
          where: { id: payment.id },
          data: {
            status: "FAILED",
            razorpayPaymentId,
            method,
          },
        }),
        // Guarded on status: PENDING so we don't clobber an order that's
        // already CONFIRMED (e.g. a race with a captured payment) — this
        // orphaned a PENDING order forever before this fix.
        prisma.order.updateMany({
          where: { id: payment.orderId, status: "PENDING" },
          data: {
            status: "CANCELLED",
            cancelledAt: new Date(),
            cancellationReason: "Payment failed",
          },
        }),
      ]);
      // Only when this event is what cancelled it: a failure arriving after
      // a capture must not stop deliveries of a paid order.
      if (cancelled.count > 0) await cancelOrderDeliveries(payment.orderId, "Payment failed");
      // Idempotent — no-op if already released by verifyPayment or a sweep.
      await releaseOrderInventory(payment.orderId);
      break;
    }

    case "refund.created":
    case "refund.processed": {
      const currentPayment = await prisma.payment.findUnique({
        where: { id: payment.id },
      });
      if (!currentPayment) break;

      // `amount_refunded` on the payment entity is Razorpay's authoritative
      // CUMULATIVE refunded total in paise. Using it (rather than the
      // amount on a single refund event, or on this one webhook delivery)
      // is what makes two partial refunds that together equal the full
      // amount correctly resolve to a full refund instead of getting stuck
      // in PARTIALLY_REFUNDED forever. Fall back to our own running total
      // plus this event's refund amount if Razorpay ever omits the field.
      const refundEntity = event.payload?.refund?.entity;
      const amountRefundedField = payloadEntity.amount_refunded;
      const cumulativeRefundedPaise =
        typeof amountRefundedField === "number"
          ? amountRefundedField
          : toPaise(Number(currentPayment.refundedAmount)) +
            Number((refundEntity?.amount as number | undefined) ?? 0);

      const totalPaise = toPaise(Number(currentPayment.amount));
      const isFullRefund = cumulativeRefundedPaise >= totalPaise;

      await prisma.$transaction([
        prisma.payment.update({
          where: { id: payment.id },
          data: {
            status: isFullRefund ? "REFUNDED" : "PARTIALLY_REFUNDED",
            refundedAmount: toRupees(cumulativeRefundedPaise),
          },
        }),
        // Reflect a full refund at the order level too — previously nothing
        // did, and Order.status stayed CONFIRMED forever.
        prisma.order.updateMany({
          where: { id: payment.orderId },
          data: isFullRefund ? { status: "REFUNDED" } : {},
        }),
      ]);

      if (isFullRefund) {
        // Only restock on a FULL refund. A partial refund in this app has
        // no concept of "which line item(s)" it covers (no partial-quantity
        // cancellation flow), so guessing what to put back into `available`
        // would risk restocking more than was actually returned. A full
        // refund unambiguously means the whole order's reservation should
        // be released the same way a cancellation does.
        await releaseOrderInventory(payment.orderId);

        // This path sets Order.status directly rather than going through
        // updateOrderStatus, so the loyalty and gift-card reversals that
        // hang off a REFUNDED transition have to be invoked here too — a
        // refund issued from the Razorpay dashboard is still a refund. Both
        // are idempotent, so a later admin-side REFUNDED does nothing twice.
        await reversePointsForOrder(payment.orderId);
        await refundGiftCardForOrder(payment.orderId);
      }
      break;
    }
  }

  return NextResponse.json({ ok: true });
}

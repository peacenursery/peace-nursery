import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { paiseOf, verifyCashfreeWebhook } from "@/lib/cashfree";
import { releaseOrderInventory } from "@/lib/inventory-reservation";
import { confirmCheckoutPayment } from "@/lib/confirm-payment";
import { toPaise, toRupees } from "@/lib/commerce/money";
import { rateLimit, clientKey } from "@/lib/rate-limit";
import { releaseOrderBenefits } from "@/lib/order-status";

/**
 * Cashfree delivers a modest number of events; anything far above this is not
 * Cashfree. The signature check already rejects forgeries, but it costs an
 * HMAC per request — this caps how much CPU an unauthenticated caller can
 * make us spend before that check runs.
 */
const WEBHOOK_LIMIT = 120;
const WEBHOOK_WINDOW_MS = 60_000;
/** A signed event older than this is a replay, not a retry worth acting on. */
const WEBHOOK_MAX_AGE_MS = 5 * 60_000;

type CashfreeEvent = {
  type?: string;
  data?: {
    order?: { order_id?: string; order_amount?: number };
    payment?: { cf_payment_id?: string | number; payment_status?: string; payment_amount?: number; payment_group?: string };
    refund?: {
      cf_refund_id?: string | number;
      refund_id?: string;
      order_id?: string;
      refund_amount?: number;
      refund_status?: string;
      status_description?: string;
    };
  };
};

/**
 * Cashfree's payment and refund webhooks (webhook versions 2023-08-01 to
 * 2026-01-01 share these fields; newer ones only add). Every branch is
 * idempotent: Cashfree retries, and verifyPayment races PAYMENT_SUCCESS.
 * Unknown orders and event types answer 200 so Cashfree stops retrying.
 */
export async function POST(request: NextRequest) {
  if (!rateLimit(`cashfreeWebhook:${await clientKey()}`, WEBHOOK_LIMIT, WEBHOOK_WINDOW_MS)) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const body = await request.text();
  const signature = request.headers.get("x-webhook-signature");
  const timestamp = request.headers.get("x-webhook-timestamp");
  if (!signature || !timestamp) {
    return NextResponse.json({ error: "Missing signature" }, { status: 400 });
  }
  if (!verifyCashfreeWebhook(body, timestamp, signature)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }
  // Cashfree signs a millisecond timestamp; it's part of the signed payload,
  // so checking its age stops a captured request being replayed later.
  const sentAt = Number(timestamp);
  if (!Number.isFinite(sentAt) || Math.abs(Date.now() - (sentAt < 1e12 ? sentAt * 1000 : sentAt)) > WEBHOOK_MAX_AGE_MS) {
    return NextResponse.json({ error: "Stale webhook" }, { status: 400 });
  }

  let event: CashfreeEvent;
  try {
    event = JSON.parse(body);
  } catch {
    // Signed but not JSON: a malformed request, not an auth failure. Must not
    // 500 a payment endpoint.
    return NextResponse.json({ error: "Malformed request body" }, { status: 400 });
  }

  const gatewayOrderId = event.data?.order?.order_id ?? event.data?.refund?.order_id;
  if (!gatewayOrderId) return NextResponse.json({ ok: true });
  // Only checkout orders have a Payment row. A doorstep QR or link (cash on
  // delivery) is confirmed by asking Cashfree at hand-over, not here; only
  // a refund of one is recorded below.
  const payment = await prisma.payment.findUnique({ where: { gatewayOrderId } });
  // Cashfree's docs show both "PAYMENT_SUCCESS" and "PAYMENT_SUCCESS_WEBHOOK":
  // read the type with or without the suffix.
  const type = event.type ? (event.type.endsWith("_WEBHOOK") ? event.type : `${event.type}_WEBHOOK`) : undefined;
  if (!payment && type !== "REFUND_STATUS_WEBHOOK") return NextResponse.json({ ok: true });

  switch (type) {
    case "PAYMENT_SUCCESS_WEBHOOK": {
      if (!payment) break;
      const p = event.data?.payment;
      // Signed by Cashfree, but still: the money must be what we asked for.
      if (p?.payment_status !== "SUCCESS" || paiseOf(p.payment_amount ?? 0) < toPaise(Number(payment.amount))) break;
      // Captures only from PENDING/FAILED and confirms only a PENDING order;
      // money for an order already closed is refunded (lib/confirm-payment.ts).
      await confirmCheckoutPayment(payment, {
        cfPaymentId: String(p.cf_payment_id ?? ""),
        method: p.payment_group ?? null,
      });
      break;
    }

    case "PAYMENT_FAILED_WEBHOOK":
    case "PAYMENT_USER_DROPPED_WEBHOOK": {
      if (!payment) break;
      // One failed ATTEMPT, not a failed order: the customer can try again
      // on the same Cashfree order and a later attempt can still succeed. So
      // the order, its deliveries and its stock stay put; an order never paid
      // is cancelled and released by sweepStaleReservations. Guarded so a
      // late failure can't overwrite a captured (or refunded) payment.
      const p = event.data?.payment;
      await prisma.payment.updateMany({
        where: { id: payment.id, status: { in: ["PENDING", "FAILED"] } },
        data: {
          status: "FAILED",
          ...(p?.cf_payment_id ? { gatewayPaymentId: String(p.cf_payment_id) } : {}),
          ...(p?.payment_group ? { method: p.payment_group } : {}),
        },
      });
      break;
    }

    case "REFUND_STATUS_WEBHOOK": {
      const r = event.data?.refund;
      if (!r?.cf_refund_id) break;
      const cfRefundId = String(r.cf_refund_id);
      const ours = r.refund_id ? await prisma.refund.findUnique({ where: { id: r.refund_id } }) : null;

      if (r.refund_status !== "SUCCESS") {
        // Cancelled or failed at the bank: our row says so, for an operator,
        // and stops counting toward the refunded total (recomputed below).
        if (!ours || !["CANCELLED", "FAILED"].includes(r.refund_status ?? "")) break;
        await prisma.refund.update({
          where: { id: ours.id },
          data: { status: "FAILED", gatewayRefundId: cfRefundId, error: (r.status_description ?? "Refund failed at Cashfree").slice(0, 500) },
        });
      } else if (ours) {
        // Record it once: ours is marked done; one made in the Cashfree
        // dashboard gets a row of its own. The unique gatewayRefundId makes
        // a replay a no-op.
        await prisma.refund.update({ where: { id: ours.id }, data: { status: "PROCESSED", gatewayRefundId: cfRefundId } });
      }
      // The rest is about a checkout payment's refunded total.
      if (!payment) break;
      if (!ours) {
        await prisma.refund.upsert({
          where: { gatewayRefundId: cfRefundId },
          update: {},
          create: {
            orderId: payment.orderId,
            amount: paiseOf(r.refund_amount ?? 0) / 100,
            reason: "Refunded from the Cashfree dashboard",
            status: "PROCESSED",
            gatewayRefundId: cfRefundId,
          },
        });
      }

      // The refunded total is the sum of the order's processed refunds, so two
      // partial refunds that together cover the payment resolve to a full one.
      const refunded = await prisma.refund.aggregate({
        where: { orderId: payment.orderId, status: "PROCESSED" },
        _sum: { amount: true },
      });
      // Never more than was charged, whatever a refund row claims.
      const refundedPaise = Math.min(toPaise(Number(refunded._sum.amount ?? 0)), toPaise(Number(payment.amount)));
      const isFullRefund = refundedPaise >= toPaise(Number(payment.amount));

      await prisma.$transaction([
        prisma.payment.update({
          where: { id: payment.id },
          data: {
            // Nothing left refunded (the only one failed): back to plain paid.
            status: isFullRefund ? "REFUNDED" : refundedPaise > 0 ? "PARTIALLY_REFUNDED" : "CAPTURED",
            refundedAmount: toRupees(refundedPaise),
          },
        }),
        prisma.order.updateMany({
          where: { id: payment.orderId },
          data: isFullRefund ? { status: "REFUNDED" } : {},
        }),
      ]);

      if (isFullRefund) {
        // Only a FULL refund restocks: a partial one doesn't say which lines
        // it covers. This path sets Order.status directly, so the loyalty
        // and gift-card reversals that hang off REFUNDED run here too — a
        // refund from the Cashfree dashboard is still a refund. All three
        // are idempotent.
        await releaseOrderInventory(payment.orderId);
        await releaseOrderBenefits(payment.orderId);
      }
      break;
    }
  }

  return NextResponse.json({ ok: true });
}

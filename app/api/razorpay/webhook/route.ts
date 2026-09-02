import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyWebhookSignature } from "@/lib/razorpay";

export async function POST(request: NextRequest) {
  const body = await request.text();
  const signature = request.headers.get("x-razorpay-signature");

  if (!signature) {
    return NextResponse.json({ error: "Missing signature" }, { status: 400 });
  }

  if (!verifyWebhookSignature(body, signature)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  const event = JSON.parse(body);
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
      break;
    }

    case "payment.failed": {
      await prisma.payment.update({
        where: { id: payment.id },
        data: {
          status: "FAILED",
          razorpayPaymentId,
          method,
        },
      });
      break;
    }

    case "refund.created":
    case "refund.processed": {
      const refundAmount = payloadEntity.amount;
      const currentPayment = await prisma.payment.findUnique({
        where: { id: payment.id },
      });
      if (
        currentPayment &&
        refundAmount >= Number(currentPayment.amount) * 100
      ) {
        await prisma.payment.update({
          where: { id: payment.id },
          data: { status: "REFUNDED" },
        });
      } else {
        await prisma.payment.update({
          where: { id: payment.id },
          data: { status: "PARTIALLY_REFUNDED" },
        });
      }
      break;
    }
  }

  return NextResponse.json({ ok: true });
}

"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { createOrder } from "@/lib/actions/orders";
import { createRazorpayOrder, verifyPaymentSignature } from "@/lib/razorpay";
import { toPaise } from "@/lib/commerce";
import { revalidatePath } from "next/cache";

export interface PaymentInitResult {
  orderId: string;
  paymentId: string;
  razorpayOrderId: string;
  amount: number;
  currency: string;
  key: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  orderNumber: string;
}

export async function initiatePayment(data: {
  addressId: string;
  couponCode?: string;
  commerceMode?: string;
}): Promise<PaymentInitResult> {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Not authenticated");

  const order = await createOrder({
    addressId: data.addressId,
    couponCode: data.couponCode,
    commerceMode: data.commerceMode,
  });

  const amountPaise = toPaise(Number(order.total));

  const razorpayOrder = await createRazorpayOrder(
    amountPaise,
    "INR",
    order.orderNumber
  );

  const payment = await prisma.payment.create({
    data: {
      orderId: order.id,
      razorpayOrderId: razorpayOrder.id,
      amount: order.total,
      currency: "INR",
      status: "PENDING",
    },
  });

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { name: true, email: true, phone: true },
  });

  const address = await prisma.address.findUnique({
    where: { id: data.addressId },
    select: { phone: true },
  });

  return {
    orderId: order.id,
    paymentId: payment.id,
    razorpayOrderId: razorpayOrder.id,
    amount: amountPaise,
    currency: "INR",
    key: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY_ID!,
    customerName: user?.name || "",
    customerEmail: user?.email || "",
    customerPhone: address?.phone || user?.phone || "",
    orderNumber: order.orderNumber,
  };
}

export async function verifyPayment(data: {
  razorpayPaymentId: string;
  razorpayOrderId: string;
  razorpaySignature: string;
}): Promise<{ success: boolean; orderId: string; error?: string }> {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Not authenticated");

  const isValid = verifyPaymentSignature(
    data.razorpayOrderId,
    data.razorpayPaymentId,
    data.razorpaySignature
  );

  const payment = await prisma.payment.findFirst({
    where: { razorpayOrderId: data.razorpayOrderId },
    include: { order: true },
  });

  if (!payment) throw new Error("Payment record not found");

  if (!isValid) {
    await prisma.payment.update({
      where: { id: payment.id },
      data: {
        status: "FAILED",
        razorpayPaymentId: data.razorpayPaymentId,
      },
    });

    return {
      success: false,
      orderId: payment.orderId,
      error: "Payment verification failed",
    };
  }

  await prisma.$transaction([
    prisma.payment.update({
      where: { id: payment.id },
      data: {
        status: "CAPTURED",
        razorpayPaymentId: data.razorpayPaymentId,
        razorpaySignature: data.razorpaySignature,
      },
    }),
    prisma.order.update({
      where: { id: payment.orderId },
      data: { status: "CONFIRMED" },
    }),
  ]);

  revalidatePath("/account/orders");
  revalidatePath("/admin/orders");

  return { success: true, orderId: payment.orderId };
}

export async function getPaymentByOrderId(orderId: string) {
  return prisma.payment.findFirst({
    where: { orderId },
    orderBy: { createdAt: "desc" },
  });
}

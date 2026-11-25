import Razorpay from "razorpay";
import crypto from "crypto";

// Created on first use, not at import: `next build` loads this module to
// collect route config and must not need payment keys.
let client: Razorpay | null = null;
const razorpay = new Proxy({} as Razorpay, {
  get: (_, prop) =>
    (client ??= new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID!, key_secret: process.env.RAZORPAY_KEY_SECRET! }))[
      prop as keyof Razorpay
    ],
});

export async function createRazorpayOrder(
  amountPaise: number,
  currency: string = "INR",
  receipt: string
): Promise<{ id: string; amount: number; currency: string }> {
  const order = await razorpay.orders.create({
    amount: Math.round(amountPaise),
    currency,
    receipt,
    payment_capture: true,
  });

  return {
    id: order.id,
    amount: Number(order.amount),
    currency: order.currency,
  };
}

/**
 * Constant-time HMAC comparison. `crypto.timingSafeEqual` throws on
 * unequal-length buffers, so a malformed/truncated signature must be
 * rejected up front rather than allowed to throw (and 500) the caller.
 */
function timingSafeEqualHex(expectedHex: string, actualHex: string): boolean {
  const expected = Buffer.from(expectedHex, "hex");
  const actual = Buffer.from(actualHex, "hex");
  if (expected.length !== actual.length || expected.length === 0) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function verifyPaymentSignature(
  razorpayOrderId: string,
  razorpayPaymentId: string,
  razorpaySignature: string
): boolean {
  const body = `${razorpayOrderId}|${razorpayPaymentId}`;
  const expectedSignature = crypto
    .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET!)
    .update(body)
    .digest("hex");

  return timingSafeEqualHex(expectedSignature, razorpaySignature);
}

export function verifyWebhookSignature(
  body: string,
  signature: string
): boolean {
  const expectedSignature = crypto
    .createHmac("sha256", process.env.RAZORPAY_WEBHOOK_SECRET!)
    .update(body)
    .digest("hex");

  return timingSafeEqualHex(expectedSignature, signature);
}

export { razorpay };

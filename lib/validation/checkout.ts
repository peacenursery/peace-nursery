import { z } from "zod";
import {
  idSchema,
  optionalTextSchema,
  parseOrError,
  parseOrThrow,
  stripNullBytes,
  textSchema,
} from "@/lib/validation";
import { ORDER_STATUSES } from "@/lib/constants";

/**
 * Checkout / payment / order-mutation schemas shared by orders, payments,
 * commerce actions, and the /api/commerce/* routes.
 */

export const customerCommerceModeSchema = z.enum(["STANDARD", "QUICK"], {
  message: "That commerce mode is not valid",
});

/** Coupon codes typed at checkout — normalised upper-case, length-bounded. */
export const checkoutCouponCodeSchema = z
  .string()
  .transform(stripNullBytes)
  .transform((s) => s.trim().toUpperCase())
  .pipe(
    z
      .string()
      .min(1, "Coupon code is required")
      .max(40, "That coupon code is not valid")
      .regex(/^[A-Z0-9_-]+$/, "That coupon code is not valid")
  );

/** Empty / missing coupon → undefined so callers can omit the filter. */
export const optionalCheckoutCouponSchema = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((s) => (typeof s === "string" ? stripNullBytes(s).trim() : ""))
  .transform((s) => (s.length === 0 ? undefined : s.toUpperCase()))
  .pipe(
    z
      .string()
      .max(40, "That coupon code is not valid")
      .regex(/^[A-Z0-9_-]+$/, "That coupon code is not valid")
      .optional()
  );

export const optionalGiftCardCodeSchema = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((s) => (typeof s === "string" ? stripNullBytes(s).trim() : ""))
  .transform((s) => (s.length === 0 ? undefined : s.toUpperCase()))
  .pipe(
    z
      .string()
      .max(40, "That gift card code is not valid")
      .regex(/^[A-Z0-9-]+$/, "That gift card code is not valid")
      .optional()
  );

export const redeemPointsSchema = z
  .number()
  .int("Points must be a whole number")
  .min(0, "Points cannot be negative")
  .max(1_000_000, "That points amount is too large");

export const checkoutInputSchema = z
  .object({
    addressId: idSchema,
    commerceMode: customerCommerceModeSchema.optional(),
    // Zod 4: a schema that *accepts* undefined is not the same as an optional
    // object key. Server Actions omit `$undefined` fields, so these must be
    // `.optional()` or checkout fails with "expected nonoptional".
    couponCode: optionalCheckoutCouponSchema.optional(),
    redeemPoints: redeemPointsSchema.optional(),
    giftCardCode: optionalGiftCardCodeSchema.optional(),
    paymentMethod: z.enum(["ONLINE", "COD"]).optional(),
  })
  .strip();

export const verifyPaymentSchema = z
  .object({
    razorpayPaymentId: textSchema(128, "Payment id"),
    razorpayOrderId: textSchema(128, "Order id"),
    razorpaySignature: textSchema(256, "Signature"),
  })
  .strip();

export const orderStatusSchema = z.enum(
  Object.values(ORDER_STATUSES) as [string, ...string[]],
  { message: "Unknown order status" }
);

export const assignDeliverySchema = z
  .object({
    assignee: z
      .union([z.string(), z.null()])
      .transform((s) => (typeof s === "string" ? stripNullBytes(s).trim() : ""))
      .transform((s) => (s.length === 0 ? null : s))
      .pipe(z.string().max(120, "Assignee name is too long").nullable()),
    phone: optionalTextSchema(20).optional(),
    notes: optionalTextSchema(500).optional(),
  })
  .strip();

export const cancelOrderSchema = z
  .object({
    orderId: idSchema,
    reason: textSchema(500, "Cancellation reason"),
  })
  .strip();

const RETURN_TYPES = ["RETURN", "REPLACEMENT", "REFUND"] as const;
const RETURN_STATUSES = ["PENDING", "APPROVED", "REJECTED", "COMPLETED"] as const;

export const createReturnRequestSchema = z
  .object({
    orderId: idSchema,
    orderItemId: idSchema.optional(),
    type: z.enum(RETURN_TYPES, { message: "That return type is not valid" }),
    reason: textSchema(500, "Reason"),
    description: optionalTextSchema(2_000).optional(),
    images: z
      .array(textSchema(500, "Image key"))
      .max(10, "Too many images")
      .optional(),
  })
  .strip();

export const updateReturnStatusSchema = z
  .object({
    id: idSchema,
    status: z.enum(RETURN_STATUSES, {
      message: "That return status is not valid",
    }),
    adminNotes: optionalTextSchema(2_000).optional(),
  })
  .strip();

export const adjustInventorySchema = z
  .object({
    variantId: idSchema,
    fulfilmentLocationId: idSchema,
    adjustment: z
      .number()
      .int("Adjustment must be a whole number")
      .min(-99_999, "That adjustment is too large")
      .max(99_999, "That adjustment is too large")
      .refine((n) => n !== 0, "Adjustment cannot be zero"),
    reason: optionalTextSchema(500).optional(),
  })
  .strip();

export const cartTotalQuerySchema = z
  .object({
    couponCode: optionalCheckoutCouponSchema.optional(),
    redeemPoints: redeemPointsSchema.optional(),
  })
  .strip();

export const cartTotalForAddressSchema = z
  .object({
    addressId: idSchema,
    couponCode: optionalCheckoutCouponSchema.optional(),
    redeemPoints: redeemPointsSchema.optional(),
  })
  .strip();

export const applyCouponSchema = z
  .object({
    code: checkoutCouponCodeSchema,
  })
  .strip();

export const productPriceQuerySchema = z
  .object({
    variantId: idSchema,
    commerceMode: customerCommerceModeSchema.optional(),
  })
  .strip();

/** Optional non-negative money (fees / caps). Distinct from moneySchema which is positive-only. */
export const nonNegativeMoneySchema = z
  .number()
  .finite("That amount is not a valid number")
  .min(0, "That amount cannot be negative")
  .max(99_999_999.99, "That amount is too large");

export function parseCheckoutInput(data: unknown) {
  return parseOrThrow(checkoutInputSchema, data);
}

export function parseVerifyPayment(data: unknown) {
  return parseOrThrow(verifyPaymentSchema, data);
}

export function parseApplyCoupon(code: unknown) {
  return parseOrThrow(checkoutCouponCodeSchema, code);
}

export function parseCreateReturn(data: unknown) {
  return parseOrError(createReturnRequestSchema, data);
}

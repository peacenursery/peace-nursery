import { CART_LINES } from "@/lib/cart-lines";
import { z } from "zod";
import {
  idSchema,
  optionalTextSchema,
  parseOrError,
  parseOrThrow,
  stripNullBytes,
  textSchema,
} from "@/lib/validation";
import { COMPLAINT_REASONS, COMPLAINT_RESOLUTIONS, MEDIA_FOLDERS, ORDER_STATUSES } from "@/lib/constants";

/**
 * Checkout / payment / order-mutation schemas shared by orders, payments,
 * commerce actions, and the /api/commerce/* routes.
 */


/** Coupon codes typed at checkout — normalised upper-case, length-bounded. */
export const checkoutCouponCodeSchema = z
  .string()
  .transform(stripNullBytes)
  .transform((s) => s.trim().toUpperCase())
  .pipe(
    z
      .string()
      .min(1, "Coupon code is required")
      .max(170, "That coupon code is not valid")
      // One code, or the applied ones plus a new one (see optionalCheckoutCouponSchema).
      .regex(/^[A-Z0-9_-]{1,40}(,[A-Z0-9_-]{1,40}){0,3}$/, "That coupon code is not valid")
  );

/** Empty / missing coupon → undefined so callers can omit the filter. */
export const optionalCheckoutCouponSchema = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((s) => (typeof s === "string" ? stripNullBytes(s).trim() : ""))
  .transform((s) => (s.length === 0 ? undefined : s.toUpperCase()))
  .pipe(
    z
      .string()
      // Up to four codes, comma-separated: one of Peace Nursery's plus
      // shops' own (lib/commerce/checkout.ts keeps at most one per shop).
      .max(170, "That coupon code is not valid")
      .regex(/^[A-Z0-9_-]{1,40}(,[A-Z0-9_-]{1,40}){0,3}$/, "That coupon code is not valid")
      .optional()
  );

/** "WELCOME10,SHOP5" → the context's couponCode and couponCodes. */
export function splitCouponCodes(codes?: string): { couponCode?: string; couponCodes?: string[] } {
  const [first, ...rest] = (codes ?? "").split(",").filter(Boolean);
  return first ? { couponCode: first, ...(rest.length ? { couponCodes: rest } : {}) } : {};
}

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

/** "Buy now" or a visitor's cart, as text (lib/cart-lines.ts). */
export const cartLinesSchema = z.string().regex(CART_LINES, "Pick the items again");

export const checkoutInputSchema = z
  .object({
    addressId: idSchema,
    // Zod 4: a schema that *accepts* undefined is not the same as an optional
    // object key. Server Actions omit `$undefined` fields, so these must be
    // `.optional()` or checkout fails with "expected nonoptional".
    couponCode: optionalCheckoutCouponSchema.optional(),
    redeemPoints: redeemPointsSchema.optional(),
    giftCardCode: optionalGiftCardCodeSchema.optional(),
    paymentMethod: z.enum(["ONLINE", "COD"]).optional(),
    /** Buy only this, not the cart. */
    buy: cartLinesSchema.optional(),
    /** The total (rupees) the customer was shown. Placing refuses if it moved. */
    expectedTotal: z.number().finite().nonnegative().max(10_000_000).optional(),
  })
  .strip();

export const verifyPaymentSchema = z
  .object({
    /** Our order id; whether it is paid is asked of Cashfree, not the browser. */
    orderId: textSchema(128, "Order id"),
  })
  .strip();

export const orderStatusSchema = z.enum(
  Object.values(ORDER_STATUSES) as [string, ...string[]],
  { message: "Unknown order status" }
);


export const cancelOrderSchema = z
  .object({
    orderId: idSchema,
    reason: textSchema(500, "Cancellation reason"),
  })
  .strip();

const RETURN_TYPES = ["REPLACEMENT", "REFUND"] as const;

/** A complaint about a delivered parcel (plan §10): which lines, why, and photos. */
export const createReturnRequestSchema = z
  .object({
    orderId: idSchema,
    deliveryId: idSchema,
    itemIds: z.array(idSchema).min(1, "Pick what was wrong").max(50),
    type: z.enum(RETURN_TYPES, { message: "Choose a replacement or a refund" }),
    reason: z.enum(COMPLAINT_REASONS, { message: "Choose what went wrong" }),
    description: optionalTextSchema(2_000).optional(),
    images: z
      .array(textSchema(500, "Image key").refine((k) => k.startsWith(`${MEDIA_FOLDERS.RETURNS}/`), "Upload the photos here"))
      .min(1, "Add at least one photo")
      .max(6, "Up to six photos"),
  })
  .strip();

export const resolveComplaintSchema = z
  .object({
    id: idSchema,
    resolution: z.enum(COMPLAINT_RESOLUTIONS, { message: "Choose a decision" }),
    /** Rupees, for PARTIAL. */
    amount: z.number().positive().max(1_000_000).optional(),
    outletAtFault: z.boolean(),
    /** Rupees to take back from a partner; defaults to what the customer got. */
    recover: z.number().min(0).max(1_000_000).optional(),
    notes: textSchema(2_000, "Note for the customer"),
  })
  .strip();

export const adjustInventorySchema = z
  .object({
    variantId: idSchema,
    outletId: idSchema,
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
    buy: cartLinesSchema.optional(),
  })
  .strip();

export const cartTotalForAddressSchema = z
  .object({
    addressId: idSchema,
    couponCode: optionalCheckoutCouponSchema.optional(),
    redeemPoints: redeemPointsSchema.optional(),
    buy: cartLinesSchema.optional(),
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

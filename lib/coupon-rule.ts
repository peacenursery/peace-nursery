import { z } from "zod";
import { optionalTextSchema } from "@/lib/validation";
import { toPaise } from "@/lib/commerce/money";

/**
 * A plain discount code, the way people think of one: % or ₹ off, maybe a
 * minimum spend, a cap, a limit and an end date. Shops and Peace Nursery's
 * admins both make these; each is stored as an ordinary COUPON_RULE so the
 * engine (lib/commerce/coupon.ts) handles it like any other rule.
 */
export const simpleCouponSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9_-]{3,20}$/, "Use 3–20 letters, numbers, - or _"),
    type: z.enum(["PERCENT", "FLAT"]),
    /** Percent (1–90) or rupees off. */
    value: z.number().finite().positive("Enter the discount"),
    /** Rupees spent before it applies. */
    minOrder: z.number().finite().min(0).max(1_000_000).nullable().optional(),
    /** Cap on a percentage discount, in rupees. */
    maxDiscount: z.number().finite().positive().max(100_000).nullable().optional(),
    usageLimit: z.number().int().positive().max(1_000_000).nullable().optional(),
    perUserLimit: z.number().int().positive().max(100).nullable().optional(),
    endAt: z.string().datetime({ offset: true }).nullable().optional(),
    description: optionalTextSchema(200).optional(),
    /** List it in the cart so shoppers can tap to apply it. */
    showInCart: z.boolean().optional(),
  })
  .refine((d) => d.type !== "PERCENT" || d.value <= 90, { message: "At most 90% off", path: ["value"] })
  .refine((d) => d.type !== "FLAT" || d.value <= 10_000, { message: "At most ₹10,000 off", path: ["value"] });

export type SimpleCouponInput = z.input<typeof simpleCouponSchema>;
type SimpleCoupon = z.output<typeof simpleCouponSchema>;

/** The rule fields a simple coupon sets. */
export function simpleCouponRule(data: SimpleCoupon) {
  return {
    type: "COUPON_RULE" as const,
    visibility: data.showInCart ? ("VISIBLE" as const) : ("HIDDEN" as const),
    conditions: data.minOrder
      ? { operator: "AND", rules: [{ field: "cart.subtotal", operator: "GREATER_THAN_OR_EQUAL", value: toPaise(data.minOrder) }] }
      : {},
    actions: { type: data.type === "PERCENT" ? "PERCENT_DISCOUNT" : "FLAT_DISCOUNT", value: data.value },
    maximumDiscount: data.type === "PERCENT" ? (data.maxDiscount ?? null) : null,
    usageLimit: data.usageLimit ?? null,
    perUserLimit: data.perUserLimit ?? 1,
    endAt: data.endAt ? new Date(data.endAt) : null,
  };
}

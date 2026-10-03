import { z } from "zod";
import {
  idSchema,
  optionalTextSchema,
  parseOrThrow,
  pincodeSchema,
  quantitySchema,
  stripNullBytes,
  textSchema,
} from "@/lib/validation";

/**
 * Runtime schemas for commerce-rule server actions.
 *
 * Kept next to validation.ts rather than inlined in the action file so the
 * shape the engine understands stays in one place, and so create/update/
 * simulate share the same enums.
 */

const RULE_TYPES = [
  "PRICE_RULE",
  "DELIVERY_RULE",
  "PROMOTION_RULE",
  "COUPON_RULE",
] as const;

const RULE_STATUSES = [
  "DRAFT",
  "SCHEDULED",
  "ACTIVE",
  "PAUSED",
  "EXPIRED",
  "ARCHIVED",
] as const;

const STACKING_STRATEGIES = ["OVERRIDE", "STACK", "STOP"] as const;

const RULE_VISIBILITIES = [
  "VISIBLE",
  "HIDDEN",
  "AUTO_APPLIED",
  "COUPON_REQUIRED",
] as const;

const RULE_COMMERCE_MODES = ["STANDARD", "QUICK", "BOTH"] as const;

const SCOPE_TYPES = [
  "PRODUCT",
  "VARIANT",
  "CATEGORY",
  "COLLECTION",
  "SERVICE_ZONE",
  "PINCODE",
  "CITY",
  "REGION",
  "FULFILMENT_LOCATION",
] as const;

const DAYS_OF_WEEK = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"] as const;

const CONDITION_OPERATORS = [
  "EQUALS",
  "NOT_EQUALS",
  "GREATER_THAN",
  "GREATER_THAN_OR_EQUAL",
  "LESS_THAN",
  "LESS_THAN_OR_EQUAL",
  "IN",
  "NOT_IN",
  "CONTAINS",
  "NOT_CONTAINS",
  "BETWEEN",
  "BEFORE",
  "AFTER",
  "STARTS_WITH",
] as const;

const ACTION_TYPES = [
  "SET_PRICE",
  "ADJUST_PRICE",
  "PERCENT_PRICE_DISCOUNT",
  "FLAT_PRICE_DISCOUNT",
  "SET_DELIVERY_FEE",
  "ADD_DELIVERY_FEE",
  "REMOVE_DELIVERY_FEE",
  "FREE_DELIVERY",
  "PERCENT_DISCOUNT",
  "FLAT_DISCOUNT",
  "BUY_X_GET_Y",
  "FREE_ITEM",
  "BUNDLE_PRICE",
  "FIXED_PRICE",
] as const;

/** Non-negative money for caps / fees (0 is allowed). */
const nonNegativeMoneySchema = z
  .number()
  .finite("That amount is not a valid number")
  .min(0, "That amount cannot be negative")
  .max(99_999_999.99, "That amount is too large");

const intBound = (max: number, label: string) =>
  z
    .number()
    .int(`${label} must be a whole number`)
    .min(0, `${label} cannot be negative`)
    .max(max, `${label} is too large`);

/**
 * Optional datetime from the admin form. Accepts Date, ISO/local strings, or
 * null (clear). Empty / invalid values are rejected rather than stored as
 * Invalid Date in Postgres.
 */
const optionalDateSchema = z
  .union([z.date(), z.string(), z.null()])
  .transform((v, ctx) => {
    if (v === null || v === "") return null;
    const d = v instanceof Date ? v : new Date(v);
    if (Number.isNaN(d.getTime())) {
      ctx.addIssue({ code: "custom", message: "That date is not valid" });
      return z.NEVER;
    }
    return d;
  })
  .optional()
  .nullable();

/** HH:mm or empty → null. */
const optionalTimeSchema = z
  .union([z.string(), z.null()])
  .transform((s) => (typeof s === "string" ? stripNullBytes(s).trim() : ""))
  .transform((s) => (s.length === 0 ? null : s))
  .pipe(
    z.union([
      z.string().regex(/^\d{2}:\d{2}$/, "Time must be HH:MM"),
      z.null(),
    ])
  )
  .optional()
  .nullable();

const ruleConditionSchema = z
  .object({
    field: textSchema(120, "Condition field"),
    operator: z.enum(CONDITION_OPERATORS, {
      message: "That condition operator is not valid",
    }),
    value: z.unknown(),
  })
  .strip();

type ConditionGroupInput = {
  operator: "AND" | "OR" | "NOT";
  rules: Array<
    | z.infer<typeof ruleConditionSchema>
    | ConditionGroupInput
  >;
};

const conditionGroupSchema: z.ZodType<ConditionGroupInput> = z.lazy(() =>
  z
    .object({
      operator: z.enum(["AND", "OR", "NOT"], {
        message: "That condition logic is not valid",
      }),
      rules: z
        .array(z.union([ruleConditionSchema, conditionGroupSchema]))
        .max(50, "Too many conditions"),
    })
    .strip()
);

const ruleActionSchema = z
  .object({
    type: z.enum(ACTION_TYPES, { message: "That action type is not valid" }),
    value: nonNegativeMoneySchema,
    maximumDiscount: nonNegativeMoneySchema.optional(),
    buyQuantity: z.number().int().min(1).max(999).optional(),
    getQuantity: z.number().int().min(1).max(999).optional(),
  })
  .strip();

const ruleScopeSchema = z
  .object({
    scopeType: z.enum(SCOPE_TYPES, { message: "That scope type is not valid" }),
    scopeId: textSchema(200, "Scope"),
    isExclusion: z.boolean().optional(),
  })
  .strip();

const couponCodeSchema = z
  .string()
  .transform(stripNullBytes)
  .transform((s) => s.trim().toUpperCase())
  .pipe(
    z
      .string()
      .min(1, "Coupon code is required")
      .max(40, "Coupon code is too long")
      .regex(/^[A-Z0-9_-]+$/, "Coupon code may only use letters, numbers, _ and -")
  );

export const createRuleSchema = z
  .object({
    name: textSchema(200, "Name"),
    type: z.enum(RULE_TYPES, { message: "That rule type is not valid" }),
    description: optionalTextSchema(2_000).optional(),
    conditions: conditionGroupSchema.optional(),
    actions: ruleActionSchema.optional(),
    priority: intBound(10_000, "Priority").optional(),
    stackingStrategy: z
      .enum(STACKING_STRATEGIES, { message: "That stacking strategy is not valid" })
      .optional(),
    commerceMode: z
      .enum(RULE_COMMERCE_MODES, { message: "That commerce mode is not valid" })
      .optional(),
    visibility: z
      .enum(RULE_VISIBILITIES, { message: "That visibility is not valid" })
      .optional(),
    maximumDiscount: nonNegativeMoneySchema.optional(),
    usageLimit: intBound(1_000_000, "Usage limit").optional(),
    perUserLimit: intBound(1_000_000, "Per-user limit").optional(),
    startAt: optionalDateSchema,
    endAt: optionalDateSchema,
    daysOfWeek: z.array(z.enum(DAYS_OF_WEEK)).max(7).optional(),
    startTime: optionalTimeSchema,
    endTime: optionalTimeSchema,
    scopes: z.array(ruleScopeSchema).max(100).optional(),
    couponCode: couponCodeSchema.optional(),
  })
  .strip()
  .superRefine((data, ctx) => {
    if (
      data.type === "COUPON_RULE" &&
      (data.couponCode === undefined || data.couponCode.length === 0)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["couponCode"],
        message: "A coupon code is required for coupon rules",
      });
    }
  });

export const updateRuleSchema = z
  .object({
    name: textSchema(200, "Name").optional(),
    type: z.enum(RULE_TYPES, { message: "That rule type is not valid" }).optional(),
    description: optionalTextSchema(2_000).optional(),
    conditions: conditionGroupSchema.optional(),
    actions: ruleActionSchema.optional(),
    priority: intBound(10_000, "Priority").optional(),
    stackingStrategy: z
      .enum(STACKING_STRATEGIES, { message: "That stacking strategy is not valid" })
      .optional(),
    commerceMode: z
      .enum(RULE_COMMERCE_MODES, { message: "That commerce mode is not valid" })
      .optional(),
    visibility: z
      .enum(RULE_VISIBILITIES, { message: "That visibility is not valid" })
      .optional(),
    maximumDiscount: nonNegativeMoneySchema.nullable().optional(),
    usageLimit: intBound(1_000_000, "Usage limit").nullable().optional(),
    perUserLimit: intBound(1_000_000, "Per-user limit").nullable().optional(),
    startAt: optionalDateSchema,
    endAt: optionalDateSchema,
    daysOfWeek: z.array(z.enum(DAYS_OF_WEEK)).max(7).optional(),
    startTime: optionalTimeSchema,
    endTime: optionalTimeSchema,
    scopes: z.array(ruleScopeSchema).max(100).optional(),
    couponCode: couponCodeSchema.optional(),
  })
  .strip();

export const simulateCheckoutSchema = z
  .object({
    commerceMode: z.enum(RULE_COMMERCE_MODES, {
      message: "That commerce mode is not valid",
    }),
    pincode: pincodeSchema.optional(),
    city: optionalTextSchema(100).optional(),
    serviceZoneId: idSchema.optional(),
    couponCode: optionalTextSchema(40).optional(),
    items: z
      .array(
        z
          .object({
            variantId: idSchema,
            quantity: quantitySchema,
          })
          .strip()
      )
      .min(1, "Add at least one item")
      .max(50, "Too many items"),
    isNewUser: z.boolean().optional(),
  })
  .strip();

export const decideRuleApprovalSchema = z
  .object({
    approvalId: idSchema,
    decision: z.enum(["APPROVED", "REJECTED"], {
      message: "Decision must be APPROVED or REJECTED",
    }),
    note: optionalTextSchema(2_000).optional(),
  })
  .strip();

export const requestRuleApprovalSchema = z
  .object({
    ruleId: idSchema,
    note: optionalTextSchema(2_000).optional(),
  })
  .strip();

export const RULE_TYPE_VALUES = RULE_TYPES;
export const RULE_STATUS_VALUES = RULE_STATUSES;
export const RULE_COMMERCE_MODE_VALUES = RULE_COMMERCE_MODES;

export function parseCreateRule(data: unknown) {
  return parseOrThrow(createRuleSchema, data);
}

export function parseUpdateRule(data: unknown) {
  return parseOrThrow(updateRuleSchema, data);
}

export function parseSimulateCheckout(data: unknown) {
  return parseOrThrow(simulateCheckoutSchema, data);
}

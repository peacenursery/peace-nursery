import type { CommerceRule, RuleScope, CouponCode } from "@/generated/prisma/client";

// ─── Condition System ────────────────────────

export type ConditionOperator =
  | "EQUALS"
  | "NOT_EQUALS"
  | "GREATER_THAN"
  | "GREATER_THAN_OR_EQUAL"
  | "LESS_THAN"
  | "LESS_THAN_OR_EQUAL"
  | "IN"
  | "NOT_IN"
  | "CONTAINS"
  | "NOT_CONTAINS"
  | "BETWEEN"
  | "BEFORE"
  | "AFTER"
  | "STARTS_WITH";

export type LogicalOperator = "AND" | "OR" | "NOT";

export interface RuleCondition {
  field: string;
  operator: ConditionOperator;
  value: unknown;
}

export interface ConditionGroup {
  operator: LogicalOperator;
  rules: (RuleCondition | ConditionGroup)[];
}

export function isConditionGroup(
  item: RuleCondition | ConditionGroup
): item is ConditionGroup {
  // Guard the null/non-object case first: `"rules" in item` throws a
  // TypeError on null, and rule conditions come from a Json column, so a
  // hand-edited or imported row can legitimately contain a null element.
  if (item === null || typeof item !== "object") return false;
  return "rules" in item && "operator" in item && Array.isArray((item as ConditionGroup).rules);
}

// ─── Action System ───────────────────────────

export type PriceActionType =
  | "SET_PRICE"
  | "ADJUST_PRICE"
  | "PERCENT_PRICE_DISCOUNT"
  | "FLAT_PRICE_DISCOUNT";

export type DeliveryActionType =
  | "SET_DELIVERY_FEE"
  | "ADD_DELIVERY_FEE"
  | "REMOVE_DELIVERY_FEE"
  | "FREE_DELIVERY";

export type PromotionActionType =
  | "PERCENT_DISCOUNT"
  | "FLAT_DISCOUNT"
  | "BUY_X_GET_Y"
  | "FREE_ITEM"
  | "BUNDLE_PRICE"
  | "FREE_DELIVERY"
  | "FIXED_PRICE";

export type ActionType = PriceActionType | DeliveryActionType | PromotionActionType;

export interface RuleAction {
  type: ActionType;
  value: number;
  maximumDiscount?: number;
  buyQuantity?: number;
  getQuantity?: number;
}

// ─── Rule Types ──────────────────────────────

export type RuleType = "PRICE_RULE" | "DELIVERY_RULE" | "PROMOTION_RULE" | "COUPON_RULE";

export type RuleStatus = "DRAFT" | "SCHEDULED" | "ACTIVE" | "PAUSED" | "EXPIRED" | "ARCHIVED";

export type StackingStrategy = "OVERRIDE" | "STACK" | "STOP";

export type RuleVisibility = "VISIBLE" | "HIDDEN" | "AUTO_APPLIED" | "COUPON_REQUIRED";

export type ScopeType =
  | "PRODUCT"
  | "VARIANT"
  | "CATEGORY"
  | "COLLECTION"
  | "MARKET"
  | "OUTLET"
  | "PINCODE"
  | "CITY"
  | "REGION";

// ─── Commerce Context ────────────────────────

export interface CartItemContext {
  variantId: string;
  productId: string;
  categoryIds: string[];
  collectionIds: string[];
  quantity: number;
  /** In paise, already the market price where the customer's city has one. */
  basePrice: number;
  weight?: number;
  sku: string;
  productName: string;
  variantName: string;
  /** PLATFORM or OUTLET (a shop's own product). Optional for old callers. */
  kind?: string;
  /** The shop that owns an OUTLET product: its own coupons apply to it. */
  ownerOutletId?: string | null;
}

export interface LocationContext {
  city?: string;
  state?: string;
  region?: string;
  pincode?: string;
  /** The pricing market (city), when the pincode is in one. */
  marketId?: string;
  /** The nearest outlet delivering here locally, if any. */
  outletId?: string;
  latitude?: number;
  longitude?: number;
}

export interface UserContext {
  id: string;
  isNew: boolean;
  orderCount: number;
  isFirstOrder: boolean;
  segments: string[];
}

export interface CommerceContext {
  user?: UserContext;
  cart: {
    items: CartItemContext[];
    subtotal: number; // in paise
    totalQuantity: number;
  };
  location?: LocationContext;
  dateTime: Date;
  couponCode?: string;
  /**
   * More codes to apply with `couponCode`: at most one of Peace Nursery's and
   * one per shop. calculateCheckout drops the rest with a reason.
   */
  couponCodes?: string[];
  /**
   * Peace Points the customer wants to spend on this cart. A request, not a
   * grant: calculateCheckout resolves it against the live ledger balance and
   * the cap, so a tampered client value can only ever redeem what the
   * customer actually holds.
   */
  redeemPoints?: number;
  /**
   * The deliveries the router split the cart into. Each pays its own fee,
   * from the outlet's own DELIVERY_RULEs (a courier delivery has no outlet,
   * so the unscoped courier fee applies). Absent: one fee for the cart.
   */
  deliveryGroups?: DeliveryGroupContext[];
}

export interface DeliveryGroupContext {
  key: string;
  /** Unset for a courier delivery. */
  outletId?: string;
  variantIds: string[];
}

// ─── Rule with Relations ─────────────────────

export type RuleWithScopes = CommerceRule & {
  scopes: RuleScope[];
  couponCode?: CouponCode | null;
};

// ─── Applied/Evaluated Rule ──────────────────

export interface AppliedRule {
  ruleId: string;
  ruleName: string;
  ruleType: RuleType;
  action: RuleAction;
  discountAmount: number; // in paise
  reason: string;
}

export interface RejectedRule {
  ruleId: string;
  ruleName: string;
  ruleType: RuleType;
  reason: string;
}

export interface EvaluatedRule {
  rule: RuleWithScopes;
  matched: boolean;
  reason: string;
}

// ─── Engine Results ──────────────────────────

export interface PricingResult {
  variantId: string;
  basePrice: number;
  effectivePrice: number;
  discount: number;
  appliedRules: AppliedRule[];
}

export interface ItemPricingResult extends PricingResult {
  quantity: number;
  lineTotal: number;
}

export interface DeliveryResult {
  baseDeliveryFee: number;
  finalDeliveryFee: number;
  freeDelivery: boolean;
  deliveryDiscount: number;
  appliedRules: AppliedRule[];
  freeDeliveryThreshold?: number;
  amountToFreeDelivery?: number;
}

export interface PromotionResult {
  itemDiscounts: Array<{
    variantId: string;
    discount: number;
    appliedRule: AppliedRule;
  }>;
  cartDiscount: number;
  freeDelivery: boolean;
  appliedRules: AppliedRule[];
}

export interface CouponResult {
  valid: boolean;
  discount: number;
  error?: string;
  couponCode?: string;
  appliedRule?: AppliedRule;
  /** A shop's own coupon: which shop funds it… */
  outletId?: string;
  /** …and how much fell on each of its lines, in paise, by variantId. */
  lineDiscounts?: Record<string, number>;
}

export interface DeliveryQuote {
  key: string;
  fee: number;
  freeDeliveryThreshold?: number;
  amountToFreeDelivery?: number;
}

export interface CheckoutResult {
  currency: string;
  items: ItemPricingResult[];
  subtotal: number;
  promotionDiscount: number;
  couponDiscount: number;
  /** Points actually spent, after balance and cap are applied. */
  pointsRedeemed: number;
  /** What those points took off the cart, in paise. */
  pointsDiscount: number;
  /** The most this customer could spend here — drives the checkout UI. */
  maxRedeemablePoints: number;
  /** Their whole balance, so the UI can say what they have. */
  pointsBalance: number;
  deliveryFee: number;
  deliveryDiscount: number;
  tax: number;
  grandTotal: number;
  freeDelivery: boolean;
  freeDeliveryThreshold?: number;
  amountToFreeDelivery?: number;
  /** One per context.deliveryGroups entry; deliveryFee is their sum. */
  deliveries?: DeliveryQuote[];
  appliedRules: AppliedRule[];
  rejectedRules: RejectedRule[];
  couponCode?: string;
  /** Set when the coupon is a shop's own: the shop that funds it. */
  couponOutletId?: string;
  /** That shop's coupon per line, in paise, by variantId (OrderItem.outletDiscount). */
  couponLineDiscounts?: Record<string, number>;
  /** Shops' coupons applied (Order.shopCouponCodes); `couponCode` is Peace Nursery's when there is one. */
  shopCouponCodes?: string[];
  /** Every applied code with what it took off, in paise — one redemption each. */
  couponsApplied?: Array<{ code: string; discount: number; outletId?: string }>;
}

export const APP_NAME = "Peace Nursery";

/**
 * Absolute origin for canonical URLs, Open Graph tags and the sitemap.
 * Crawlers and social scrapers cannot resolve relative URLs, so this has to
 * be absolute even in development. Override per environment with
 * NEXT_PUBLIC_SITE_URL; the localhost fallback keeps dev working without it.
 */
export const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ?? "http://localhost:3000";
/**
 * A post-login destination taken from the URL, reduced to a same-site path.
 * "//evil.com" and "/\evil.com" are protocol-relative to a browser, so only a
 * single leading slash followed by something else is accepted.
 */
export function safeNext(next: string | null | undefined): string {
  return next && /^\/(?![/\\])/.test(next) ? next : "/";
}

/** A customer's private realtime channel (lib/realtime.ts, chat widget). The
 * shape is load-bearing: the RLS policy in migration support_realtime only
 * admits `support:<auth uid>`. */
export function supportTopic(userId: string): string {
  return `support:${userId}`;
}

export const APP_DESCRIPTION =
  "Plants, pots and little things that make home feel more like yours.";

export const ITEMS_PER_PAGE = 12;
export const ADMIN_ITEMS_PER_PAGE = 20;

export const COMMERCE_MODES = {
  STANDARD: "STANDARD",
  QUICK: "QUICK",
} as const;

/**
 * Flip to `true` when Peace Quick ships. While false, every customer and admin
 * surface that offers Quick is hidden, and `commerceMode=QUICK` is ignored so
 * deep links cannot open a Quick-only catalogue.
 *
 * Quick commerce is dropped; this flag and its code go in Phase 1 of
 * docs/MARKETPLACE_PLAN.md.
 */
export const QUICK_COMMERCE_ENABLED = false;

/**
 * Flip to `true` when the in-app support chat ships to customers. While false,
 * the floating chat widget and /admin/support are hidden; contact is email via
 * /contact → NEXT_PUBLIC_SUPPORT_EMAIL.
 *
 * Deferred past first launch; switched on in Phase 6 of docs/MARKETPLACE_PLAN.md.
 */
export const SUPPORT_CHAT_ENABLED = false;

/** Cash on delivery at checkout. Collected by the rider; marked paid on DELIVERED. */
export const COD_ENABLED = true;

/**
 * Public support contact. NEXT_PUBLIC_ so client UI (footer, contact form) can
 * read them. EMAIL_REPLY_TO overrides the inbox used for Resend Reply-To /
 * contact-form delivery when it must differ from the published address.
 */
export const SUPPORT_EMAIL =
  process.env.NEXT_PUBLIC_SUPPORT_EMAIL ??
  process.env.EMAIL_REPLY_TO ??
  "support@peacenursery.in";

/** Digits or +91… — empty means the UI omits the phone line. */
export const SUPPORT_PHONE = process.env.NEXT_PUBLIC_SUPPORT_PHONE ?? "";

export const PRODUCT_STATUSES = {
  DRAFT: "DRAFT",
  PUBLISHED: "PUBLISHED",
  ARCHIVED: "ARCHIVED",
} as const;

/**
 * The one vocabulary for Order.status. Both commerce modes share these keys;
 * only the customer-facing labels differ (see ORDER_STEP_LABELS below), so a
 * Quick order and a Standard order can never drift into separate state
 * machines the way they did before.
 *
 * PROGRESS_ORDER is the happy path, in order. CANCELLED and REFUNDED are
 * terminal exits from it and deliberately live outside the sequence.
 */
export const ORDER_STATUSES = {
  PENDING: "PENDING",
  CONFIRMED: "CONFIRMED",
  PROCESSING: "PROCESSING",
  PACKED: "PACKED",
  OUT_FOR_DELIVERY: "OUT_FOR_DELIVERY",
  DELIVERED: "DELIVERED",
  CANCELLED: "CANCELLED",
  REFUNDED: "REFUNDED",
} as const;

export type OrderStatus = (typeof ORDER_STATUSES)[keyof typeof ORDER_STATUSES];

/** The happy path, in sequence. Excludes the terminal exits. */
export const ORDER_PROGRESS_ORDER = [
  ORDER_STATUSES.PENDING,
  ORDER_STATUSES.CONFIRMED,
  ORDER_STATUSES.PROCESSING,
  ORDER_STATUSES.PACKED,
  ORDER_STATUSES.OUT_FOR_DELIVERY,
  ORDER_STATUSES.DELIVERED,
] as const;

export function isOrderStatus(value: string): value is OrderStatus {
  return (Object.values(ORDER_STATUSES) as string[]).includes(value);
}

/**
 * Customer-facing step labels per commerce mode. Same keys, different words:
 * a Quick order is "Picking"/"Ready", a Standard one "Processing"/"Packed".
 */
export const ORDER_STEP_LABELS: Record<"STANDARD" | "QUICK", Record<string, string>> = {
  STANDARD: {
    PENDING: "Order Placed",
    CONFIRMED: "Confirmed",
    PROCESSING: "Processing",
    PACKED: "Packed",
    OUT_FOR_DELIVERY: "Out for Delivery",
    DELIVERED: "Delivered",
  },
  QUICK: {
    PENDING: "Order Placed",
    CONFIRMED: "Confirmed",
    PROCESSING: "Picking",
    PACKED: "Ready",
    OUT_FOR_DELIVERY: "On the way",
    DELIVERED: "Delivered",
  },
};

/**
 * One line saying what is actually happening at each step.
 *
 * The customer timeline shows a label and, when the step is reached, this.
 * There is deliberately no per-step timestamp anywhere: nothing records when
 * an order entered each status — only createdAt and deliveredAt exist — so a
 * time printed beside "Packed" would be invented. Adding an order status
 * history table is what would make those real.
 */
export const ORDER_STEP_DETAILS: Record<
  "STANDARD" | "QUICK",
  Record<string, string>
> = {
  STANDARD: {
    PENDING: "We have your order and are confirming payment.",
    CONFIRMED: "Payment confirmed. It joins the morning pick.",
    PROCESSING: "Our growers are selecting and checking your plants.",
    PACKED: "Wrapped and boxed for transit.",
    OUT_FOR_DELIVERY: "With the courier and on its way to you.",
    DELIVERED: "Handed over. Add it to My Plants for care reminders.",
  },
  QUICK: {
    PENDING: "We have your order and are confirming payment.",
    CONFIRMED: "Payment confirmed. The nursery has been told.",
    PROCESSING: "Someone is walking the rows picking your plants.",
    PACKED: "Packed and waiting for a rider.",
    OUT_FOR_DELIVERY: "A rider has it and is heading your way.",
    DELIVERED: "Handed over. Add it to My Plants for care reminders.",
  },
};

/**
 * The two terminal exits, which are not part of ORDER_STEP_LABELS because
 * they are not steps.
 */
const ORDER_EXIT_LABELS: Record<string, string> = {
  CANCELLED: "Cancelled",
  REFUNDED: "Refunded",
};

/**
 * A customer-facing label for any order status, in the right mode's wording.
 *
 * Exists because the account pages were rendering the raw enum — a customer
 * was being shown "OUT_FOR_DELIVERY".
 */
export function orderStatusLabel(
  status: string,
  mode: string = "STANDARD"
): string {
  const table =
    ORDER_STEP_LABELS[mode === "QUICK" ? "QUICK" : "STANDARD"];
  return table[status] ?? ORDER_EXIT_LABELS[status] ?? status;
}

/**
 * Statuses at which an operator can name the person delivering, and at which
 * the customer is shown that name. Before PACKED there is nothing to hand
 * over; after DELIVERED it is history but still worth showing.
 */
export const DELIVERY_ASSIGNABLE_STATUSES: readonly string[] = [
  ORDER_STATUSES.PROCESSING,
  ORDER_STATUSES.PACKED,
  ORDER_STATUSES.OUT_FOR_DELIVERY,
];

export const PAYMENT_STATUSES = {
  PENDING: "PENDING",
  AUTHORIZED: "AUTHORIZED",
  CAPTURED: "CAPTURED",
  FAILED: "FAILED",
  REFUNDED: "REFUNDED",
  PARTIALLY_REFUNDED: "PARTIALLY_REFUNDED",
  CANCELLED: "CANCELLED",
} as const;

export const MEDIA_FOLDERS = {
  PRODUCTS: "products",
  AVATARS: "avatars",
  CATEGORIES: "categories",
  COLLECTIONS: "collections",
  BANNERS: "banners",
  REVIEWS: "reviews",
  RETURNS: "returns",
  SUPPORT: "support",
} as const;

/**
 * Catalogue media. Staff-only to upload, served from the public bucket.
 *
 * Public on purpose: these are the images in product pages, Open Graph
 * previews and the Product JSON-LD. A presigned URL expires, so it cannot be
 * cached by a browser or CDN and is useless to a social scraper or to Google.
 */
export const STAFF_MEDIA_FOLDERS: readonly string[] = [
  MEDIA_FOLDERS.PRODUCTS,
  MEDIA_FOLDERS.CATEGORIES,
  MEDIA_FOLDERS.COLLECTIONS,
  MEDIA_FOLDERS.BANNERS,
];

/**
 * Customer-uploaded media: review photos, damage-claim evidence, chat
 * attachments. Any signed-in user may upload; reads go through short-lived
 * presigned GET URLs so a damage photo is not readable by anyone who guesses
 * the path.
 *
 * These are stored as STORAGE KEYS in the database, not URLs — a URL would
 * expire and be useless the moment it was saved.
 */
export const CUSTOMER_MEDIA_FOLDERS: readonly string[] = [
  MEDIA_FOLDERS.REVIEWS,
  MEDIA_FOLDERS.RETURNS,
  MEDIA_FOLDERS.SUPPORT,
  MEDIA_FOLDERS.AVATARS,
];

/** How long a presigned read URL stays valid. Long enough to load a page,
 *  short enough that a leaked link stops working quickly. */
export const SIGNED_READ_TTL_SECONDS = 15 * 60;

/** Ceiling per uploaded file, enforced before a presigned URL is issued. */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/** Real image/video types accepted by app/api/upload/route.ts. Anything
 * else (notably text/html, which would be stored-XSS on the public
 * bucket) is rejected before a signed URL is ever issued. The same list is
 * set as allowed_mime_types on both Supabase buckets — change both. */
export const ALLOWED_UPLOAD_CONTENT_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
  "video/mp4",
  "video/webm",
  "video/quicktime",
] as const;

export const RULE_TYPES = {
  PRICE_RULE: "PRICE_RULE",
  DELIVERY_RULE: "DELIVERY_RULE",
  PROMOTION_RULE: "PROMOTION_RULE",
  COUPON_RULE: "COUPON_RULE",
} as const;

export const RULE_STATUSES = {
  DRAFT: "DRAFT",
  SCHEDULED: "SCHEDULED",
  ACTIVE: "ACTIVE",
  PAUSED: "PAUSED",
  EXPIRED: "EXPIRED",
  ARCHIVED: "ARCHIVED",
} as const;

export const STACKING_STRATEGIES = {
  OVERRIDE: "OVERRIDE",
  STACK: "STACK",
  STOP: "STOP",
} as const;

export const RULE_VISIBILITIES = {
  VISIBLE: "VISIBLE",
  HIDDEN: "HIDDEN",
  AUTO_APPLIED: "AUTO_APPLIED",
  COUPON_REQUIRED: "COUPON_REQUIRED",
} as const;

export const CONDITION_OPERATORS = {
  EQUALS: "EQUALS",
  NOT_EQUALS: "NOT_EQUALS",
  GREATER_THAN: "GREATER_THAN",
  GREATER_THAN_OR_EQUAL: "GREATER_THAN_OR_EQUAL",
  LESS_THAN: "LESS_THAN",
  LESS_THAN_OR_EQUAL: "LESS_THAN_OR_EQUAL",
  IN: "IN",
  NOT_IN: "NOT_IN",
  CONTAINS: "CONTAINS",
  BETWEEN: "BETWEEN",
} as const;

export const ACTION_TYPES = {
  PERCENT_DISCOUNT: "PERCENT_DISCOUNT",
  FLAT_DISCOUNT: "FLAT_DISCOUNT",
  SET_PRICE: "SET_PRICE",
  ADJUST_PRICE: "ADJUST_PRICE",
  FREE_DELIVERY: "FREE_DELIVERY",
  SET_DELIVERY_FEE: "SET_DELIVERY_FEE",
} as const;

export const SCOPE_TYPES = {
  PRODUCT: "PRODUCT",
  VARIANT: "VARIANT",
  CATEGORY: "CATEGORY",
  COLLECTION: "COLLECTION",
  SERVICE_ZONE: "SERVICE_ZONE",
  PINCODE: "PINCODE",
  CITY: "CITY",
  REGION: "REGION",
} as const;

/**
 * Quick delivery promise when a zone has no preset of its own, in minutes.
 *
 * The ETA is a flat per-zone number the operator sets, not a computed figure.
 * An earlier version summed picking + packing + rider assignment + travel +
 * buffer, with travel coming from the Google Distance Matrix API — that put a
 * paid external call in the product-page render path to produce a number
 * finer-grained than the range actually shown to the customer, and made Quick
 * ETAs depend on a working Maps key. A preset is honest about what it is: an
 * operational promise, not a prediction.
 */
export const QUICK_ETA_DEFAULT_MINUTES = 24 * 60;

/**
 * Turn a minutes preset into something a customer reads naturally.
 *
 * Lives in constants rather than lib/delivery-availability.ts because both a
 * client component (the admin zone form) and server code need it — and that
 * module imports Prisma, so pulling it into a client bundle breaks the build.
 */
export function formatQuickEta(minutes: number): string {
  if (minutes < 60) return `~${minutes} min`;
  if (minutes < 24 * 60) {
    const hours = Math.round(minutes / 60);
    return hours === 1 ? "~1 hour" : `~${hours} hours`;
  }
  if (minutes === 24 * 60) return "within 24 hours";
  const days = Math.round(minutes / (24 * 60));
  return days === 1 ? "within a day" : `within ${days} days`;
}

/** Standard delivery day range when no service zone matched. */
export const STANDARD_ETA_DAYS = { MIN: 3, MAX: 6 } as const;

export const DELIVERY_TIMEZONE = "Asia/Kolkata";

/** PENDING orders older than this hold their inventory reservation forever
 * unless released — see app/api/cron/release-reservations/route.ts and the
 * lazy sweep in lib/actions/orders.ts. */
export const RESERVATION_TIMEOUT_MINUTES = 15;

/**
 * Customer segment slugs. These are the values the rule engine matches on via
 * the `user.segments` condition field, so they must stay in sync with the
 * CustomerSegment rows seeded in prisma/seed.ts — a typo here silently stops
 * a targeted rule from ever matching.
 */
/**
 * Support ticket lifecycle.
 *
 * Lives here rather than in lib/actions/support.ts because a "use server"
 * file may only export async functions — exporting this const from there
 * throws "A 'use server' file can only export async functions" at runtime.
 */
export const TICKET_STATUSES = [
  "OPEN",
  "ASSIGNED",
  "IN_PROGRESS",
  "WAITING_CUSTOMER",
  "RESOLVED",
  "CLOSED",
] as const;

export const SEGMENT_SLUGS = {
  NEW_USER: "NEW_USER",
  FIRST_ORDER: "FIRST_ORDER",
  REPEAT_CUSTOMER: "REPEAT_CUSTOMER",
  HIGH_VALUE: "HIGH_VALUE",
  VIP: "VIP",
  QUICK_CUSTOMER: "QUICK_CUSTOMER",
} as const;

/**
 * Business policy, not implementation detail — expect these to change, and
 * change them here rather than inline. Spend figures are in RUPEES, matching
 * Order.total (a Decimal in rupees), not the engine's paise.
 */
export const SEGMENT_THRESHOLDS = {
  REPEAT_CUSTOMER_ORDERS: 3,
  HIGH_VALUE_RUPEES: 5_000,
  VIP_RUPEES: 20_000,
} as const;

/**
 * What a customer can record against a plant they own. WATERED is the only
 * one that moves the reminder clock — fertilising does not reset when the
 * plant next needs water.
 */
export const PLANT_CARE_ACTIONS = {
  WATERED: "WATERED",
  FERTILISED: "FERTILISED",
  REPOTTED: "REPOTTED",
  PRUNED: "PRUNED",
  NOTE: "NOTE",
} as const;

export type PlantCareAction =
  (typeof PLANT_CARE_ACTIONS)[keyof typeof PLANT_CARE_ACTIONS];

export const PLANT_CARE_ACTION_LABELS: Record<string, string> = {
  WATERED: "Watered",
  FERTILISED: "Fertilised",
  REPOTTED: "Repotted",
  PRUNED: "Pruned",
  NOTE: "Note",
};

export function isPlantCareAction(value: string): value is PlantCareAction {
  return (Object.values(PLANT_CARE_ACTIONS) as string[]).includes(value);
}

/** Guard rails on a customer-supplied watering interval. */
export const MIN_WATERING_INTERVAL_DAYS = 1;
export const MAX_WATERING_INTERVAL_DAYS = 120;

// ─────────────────────────────────────────────
// LOYALTY — PEACE POINTS
// ─────────────────────────────────────────────

/**
 * The whole economics of the scheme, in one place, so changing what the
 * business gives away is a one-line edit and not an archaeology exercise.
 *
 * These are placeholder rates chosen to be defensible, NOT a business
 * decision anyone has signed off: ₹10 spent earns 1 point, a point is worth
 * ₹0.50, and at most 20% of a cart can be paid in points. That is roughly 5%
 * back, capped. The owner should set the real numbers before launch.
 */
export const POINTS_EARNED_PER_RUPEE_SPENT = 1 / 10;

/** What one point is worth when spent, in paise. Engine money is paise. */
export const POINT_VALUE_PAISE = 50;

/** Below this, redemption is more friction than it's worth. */
export const MIN_REDEEMABLE_POINTS = 100;

/** Points can never pay for the whole cart; this caps their share of it. */
export const MAX_POINTS_SHARE_OF_SUBTOTAL = 0.2;

/** Points expire this long after they are earned. */
export const POINTS_EXPIRY_MONTHS = 12;

/**
 * Why a ledger row exists. The ledger is append-only and a balance is the
 * sum of its deltas, so every change to someone's points is explainable.
 */
export const POINTS_REASONS = {
  EARNED_ORDER: "EARNED_ORDER",
  REDEEMED_ORDER: "REDEEMED_ORDER",
  REFUNDED_ORDER: "REFUNDED_ORDER",
  EXPIRED: "EXPIRED",
  ADMIN_ADJUSTMENT: "ADMIN_ADJUSTMENT",
} as const;

export type PointsReason =
  (typeof POINTS_REASONS)[keyof typeof POINTS_REASONS];

export const POINTS_REASON_LABELS: Record<string, string> = {
  EARNED_ORDER: "Earned on an order",
  REDEEMED_ORDER: "Spent on an order",
  REFUNDED_ORDER: "Returned after a refund",
  EXPIRED: "Expired",
  ADMIN_ADJUSTMENT: "Adjusted by Peace Nursery",
};

/**
 * How many points may actually be spent on a cart of this size, given the
 * balance, the minimum and the cap on points' share of a cart.
 *
 * Pure, and here rather than in lib/loyalty.ts, so the checkout UI can reason
 * about the cap without importing a Prisma-touching module.
 */
export function maxRedeemablePoints(
  balance: number,
  subtotalPaise: number
): number {
  if (balance < MIN_REDEEMABLE_POINTS) return 0;
  if (subtotalPaise <= 0) return 0;

  const capPaise = Math.floor(subtotalPaise * MAX_POINTS_SHARE_OF_SUBTOTAL);
  const capPoints = Math.floor(capPaise / POINT_VALUE_PAISE);
  const spendable = Math.min(balance, capPoints);

  // Below the minimum after capping, there is nothing worth redeeming.
  return spendable >= MIN_REDEEMABLE_POINTS ? spendable : 0;
}

/** What a number of points is worth, in paise. Engine money is paise. */
export function pointsToPaise(points: number): number {
  return Math.max(0, Math.floor(points) * POINT_VALUE_PAISE);
}

/** Points earned by an order of this rupee value. Always a whole number. */
export function pointsForOrderValue(rupees: number): number {
  if (!Number.isFinite(rupees) || rupees <= 0) return 0;
  return Math.floor(rupees * POINTS_EARNED_PER_RUPEE_SPENT);
}

// ─────────────────────────────────────────────
// HIGH-RISK RULE APPROVAL
// ─────────────────────────────────────────────

/**
 * A rule is high-risk when a mistake in it is expensive and hard to undo:
 * a big percentage off, a big flat amount, or free delivery for everyone.
 * These are the shapes that caused the pre-existing "free delivery applying
 * to every cart" defect, which is exactly what a second pair of eyes is for.
 */
export const HIGH_RISK_PERCENT_DISCOUNT = 25;
export const HIGH_RISK_FLAT_DISCOUNT_RUPEES = 1000;

export const RULE_APPROVAL_STATUSES = {
  PENDING: "PENDING",
  APPROVED: "APPROVED",
  REJECTED: "REJECTED",
} as const;

export type RuleApprovalStatus =
  (typeof RULE_APPROVAL_STATUSES)[keyof typeof RULE_APPROVAL_STATUSES];

/**
 * Whether a rule needs a second admin before it can go live.
 *
 * Pure so both the server action and the admin UI can ask the same question
 * and never disagree about whether a rule is high-risk.
 *
 * `scopeCount` of 0 means the rule is unscoped — it applies to every product
 * in every zone, which is how a discount meant for one category ends up on
 * the whole catalogue.
 */
export function isHighRiskRule(input: {
  actions: unknown;
  conditions?: unknown;
  maximumDiscount?: number | null;
  scopeCount: number;
}): boolean {
  const action = input.actions as { type?: string; value?: number } | null;
  if (!action || typeof action !== "object") return false;

  const value = typeof action.value === "number" ? action.value : 0;

  if (action.type === "PERCENT_DISCOUNT" || action.type === "PERCENT_PRICE_DISCOUNT") {
    if (value >= HIGH_RISK_PERCENT_DISCOUNT) return true;
  }
  if (action.type === "FLAT_DISCOUNT" || action.type === "FLAT_PRICE_DISCOUNT") {
    if (value >= HIGH_RISK_FLAT_DISCOUNT_RUPEES) return true;
  }
  if (
    input.maximumDiscount != null &&
    input.maximumDiscount >= HIGH_RISK_FLAT_DISCOUNT_RUPEES
  ) {
    return true;
  }
  // Free delivery for everybody, with NOTHING narrowing who gets it — no
  // scope and no condition. A threshold offer ("free over ₹499") is scoped by
  // its condition and is ordinary business, not high-risk; treating those as
  // high-risk would put a second approver on every routine promotion and
  // train people to rubber-stamp. This unscoped, unconditional shape is
  // exactly the pre-existing "free delivery applying to every cart" defect.
  if (action.type === "FREE_DELIVERY" || action.type === "REMOVE_DELIVERY_FEE") {
    const conditions = input.conditions as { rules?: unknown[] } | null;
    const conditionCount = Array.isArray(conditions?.rules)
      ? conditions.rules.length
      : 0;
    if (input.scopeCount === 0 && conditionCount === 0) return true;
  }
  return false;
}

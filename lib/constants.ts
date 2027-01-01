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
  // Browsers drop tabs and newlines inside a URL, so "/\t/evil.com" becomes
  // "//evil.com": control characters, spaces and backslashes are refused, and
  // the result must still resolve to this origin.
  if (!next || !/^\/(?![/\\])/.test(next) || /[\u0000- \u007f\\]/.test(next)) return "/";
  try {
    const base = "http://same.origin";
    const url = new URL(next, base);
    return url.origin === base ? url.pathname + url.search + url.hash : "/";
  } catch {
    return "/";
  }
}


export const APP_DESCRIPTION =
  "Plants, pots and little things that make home feel more like yours.";

export const ITEMS_PER_PAGE = 12;
export const ADMIN_ITEMS_PER_PAGE = 20;
/** A customer's own lists (orders, complaints, points, wishlist). */
export const ACCOUNT_ITEMS_PER_PAGE = 10;


/**
 * Flip to `true` when the in-app support chat ships to customers. While false,
 * the floating chat widget and /admin/support are hidden; contact is email via
 * /contact → NEXT_PUBLIC_SUPPORT_EMAIL.
 *
 * Deferred past first launch; switched on in Phase 6 of docs/MARKETPLACE_PLAN.md.
 */
export const SUPPORT_CHAT_ENABLED = true;

/**
 * Cash on delivery: offered only when the market and every delivering outlet
 * allow it, no delivery goes by courier, and the order is at most this much
 * (plan §1.3). Collected by the rider, per delivery.
 */
export const COD_MAX_ORDER_RUPEES = 3000;

/**
 * Public support contact. NEXT_PUBLIC_ so client UI (footer, contact form) can
 * read them. EMAIL_REPLY_TO overrides the inbox used for Resend Reply-To /
 * contact-form delivery when it must differ from the published address.
 */
export const SUPPORT_EMAIL =
  process.env.NEXT_PUBLIC_SUPPORT_EMAIL ??
  process.env.EMAIL_REPLY_TO ??
  "contact@peacenursery.in";

/** Digits or +91… — empty means the UI omits the phone line. */
export const SUPPORT_PHONE = process.env.NEXT_PUBLIC_SUPPORT_PHONE ?? "";

export const PRODUCT_STATUSES = {
  DRAFT: "DRAFT",
  PENDING_REVIEW: "PENDING_REVIEW",
  PUBLISHED: "PUBLISHED",
  REJECTED: "REJECTED",
  ARCHIVED: "ARCHIVED",
} as const;

/** Where a product is sold. SHOP: only by scanning its QR in the shop, and hidden everywhere else. */
export const SELL_CHANNELS = { BOTH: "BOTH", ONLINE: "ONLINE", SHOP: "SHOP" } as const;
export const SELL_CHANNEL_LABELS: Record<string, string> = { BOTH: "Online and shop", ONLINE: "Online only", SHOP: "Shop only" };
/** What the public site may show or sell. Every customer-facing product query uses this (10-static checks). */
export const SOLD_ONLINE = { status: "PUBLISHED", sellChannel: { not: "SHOP" } };
export const soldOnline = (p: { status: string; sellChannel: string }) => p.status === "PUBLISHED" && p.sellChannel !== "SHOP";

/** A size's prices as stored: shop-only has one price, online-only has no shop price. */
export function pricesFor(channel: string, v: { price: number; comparePrice?: number | null; shopPrice?: number | null }) {
  if (channel === SELL_CHANNELS.SHOP) return { price: v.price, comparePrice: null, shopPrice: v.price };
  return { price: v.price, comparePrice: v.comparePrice ?? null, shopPrice: channel === SELL_CHANNELS.ONLINE ? null : (v.shopPrice ?? null) };
}

/** Platform products are the owner's catalogue; outlet products belong to one outlet. */
export const PRODUCT_KINDS = {
  PLATFORM: "PLATFORM",
  OUTLET: "OUTLET",
} as const;

/** NONE ships anywhere a source reaches; LOCAL_ONLY never goes by courier. */
export const DELIVERY_RESTRICTIONS = {
  NONE: "NONE",
  LOCAL_ONLY: "LOCAL_ONLY",
} as const;

export const OUTLET_TYPES = {
  OWN: "OWN",
  PARTNER: "PARTNER",
} as const;

export const OUTLET_STATUSES = {
  APPLIED: "APPLIED",
  ACTIVE: "ACTIVE",
  SUSPENDED: "SUSPENDED",
  REJECTED: "REJECTED",
} as const;

/** Inventory.listingStatus. Only APPROVED stock is sellable. */
export const LISTING_STATUSES = {
  PENDING: "PENDING",
  APPROVED: "APPROVED",
  REJECTED: "REJECTED",
  PAUSED: "PAUSED",
} as const;

/**
 * The least Peace Nursery must keep on a platform-product line a partner
 * fulfils, after the partner's supply price and the gateway fee (plan §5).
 * Below it the listing is not viable in that market. Owner-to-confirm.
 */
export const MIN_CONTRIBUTION_MARGIN_RUPEES = 20;

/**
 * The payment gateway's (Cashfree's) standard fee: estimates margins before a
 * payment exists, and is what a partner is charged on its online share.
 * Owner-to-confirm against the Cashfree plan.
 */
export const GATEWAY_FEE_RATE = 0.02;

/**
 * What a partner delivery owes the outlet (plan §8.2). Rates are
 * owner-to-confirm and the tax ones CA-to-confirm (§8.6).
 */
export const DEFAULT_COMMISSION_PERCENT = 12;
/** Highest commission an outlet may offer or a reviewer may set (lib/commission.ts). */
export const MAX_COMMISSION_PERCENT = 60;
/** A shop's coupon above this % (or this many rupees flat) off waits for Peace Nursery's approval. */
export const OUTLET_COUPON_AUTO_APPROVE_MAX_PERCENT = 30;
export const OUTLET_COUPON_AUTO_APPROVE_MAX_FLAT = 300;
/** Lowest commission an outlet may offer on its own product. */
export const MIN_OFFERED_COMMISSION_PERCENT = 5;
export const GST_ON_COMMISSION_RATE = 0.18;
/** GST TCS (s.52) and income-tax TDS (194-O), on outlet-product lines only. */
export const TCS_RATE = 0.01;
export const TDS_RATE = 0.001;
/** A delivery's earnings can be withdrawn this long after it: the return window. */
export const RETURN_WINDOW_HOURS = { PLANT: 48, OTHER: 7 * 24 } as const;
/** Cash an outlet still owes after this many days switches its COD off. */
export const COD_DEBT_DAYS = 14;
/** Cash a rider of an own outlet hasn't handed in after this many days: staff are told. */
export const CASH_HANDOVER_ALERT_DAYS = 3;
/** Smallest withdrawal an outlet can ask for, in rupees. */
export const MIN_WITHDRAWAL_RUPEES = 100;

/**
 * OutletLedgerEntry.kind — one line of an outlet's wallet statement. A
 * delivered order books several (sale, fee, commission, taxes, cash kept,
 * coupons), each signed: + Peace Nursery owes the outlet, − the outlet owes.
 */
export const LEDGER_KINDS = {
  /** Outlet products sold, at the price the customer was charged before coupons. */
  SALE: "SALE",
  /** Platform products the outlet supplied, at the frozen supply price. */
  SUPPLY: "SUPPLY",
  DELIVERY_FEE: "DELIVERY_FEE",
  COMMISSION: "COMMISSION",
  COMMISSION_GST: "COMMISSION_GST",
  TCS: "TCS",
  TDS: "TDS",
  GATEWAY_FEE: "GATEWAY_FEE",
  /** The outlet's own coupon: it funds the discount on its products. */
  SHOP_COUPON: "SHOP_COUPON",
  /** Peace Nursery's coupon or points: ₹0, a note that Peace Nursery paid it. */
  PLATFORM_DISCOUNT: "PLATFORM_DISCOUNT",
  COD_CASH: "COD_CASH",
  /** Paid out to the outlet offline on its request (WithdrawalRequest). */
  WITHDRAWAL: "WITHDRAWAL",
  RECOVERY: "RECOVERY",
  ADJUSTMENT: "ADJUSTMENT",
  // Before 18 Nov 2026: one net EARNING per delivery and Razorpay Route
  // transfers. Old rows keep these kinds.
  EARNING: "EARNING",
  TRANSFER: "TRANSFER",
  REVERSAL: "REVERSAL",
} as const;

export const LEDGER_KIND_LABELS: Record<string, string> = {
  SALE: "Your products sold",
  SUPPLY: "Peace Nursery products you supplied",
  DELIVERY_FEE: "Delivery fee",
  COMMISSION: "Commission",
  COMMISSION_GST: "GST on commission",
  TCS: "TCS (GST, 1%)",
  TDS: "TDS (income tax, 0.1%)",
  GATEWAY_FEE: "Payment gateway fee",
  SHOP_COUPON: "Your coupon",
  PLATFORM_DISCOUNT: "Discount paid by Peace Nursery",
  COD_CASH: "Cash your delivery person collected",
  WITHDRAWAL: "Paid to you",
  RECOVERY: "Recovered for a complaint",
  ADJUSTMENT: "Adjustment",
  EARNING: "Order delivered",
  TRANSFER: "Paid to your bank",
  REVERSAL: "Payment pulled back",
};

/** Statement order within one delivery: what came in, then what came off. */
export const LEDGER_LINE_ORDER = [
  "SALE", "SUPPLY", "DELIVERY_FEE", "SHOP_COUPON", "PLATFORM_DISCOUNT", "COMMISSION", "COMMISSION_GST",
  "TCS", "TDS", "GATEWAY_FEE", "COD_CASH", "RECOVERY", "EARNING", "TRANSFER", "REVERSAL",
];

/** One sentence per kind: why the line is on the statement. */
export const LEDGER_KIND_EXPLAINED: Record<string, string> = {
  SALE: "What the customer was charged for your own products in this order, before any coupon.",
  SUPPLY: "Peace Nursery's products you packed and sent, paid at the supply price agreed when you took the order.",
  DELIVERY_FEE: "The delivery fee the customer paid for this delivery goes to you.",
  COMMISSION: "Peace Nursery's commission on what you sold, at each product's agreed rate.",
  COMMISSION_GST: "18% GST on the commission, charged by Peace Nursery.",
  TCS: "1% tax collected at source under GST on your own products' sales. It's credited to your GSTIN.",
  TDS: "0.1% income-tax TDS (section 194-O) on your own products' sales. It's credited to your PAN.",
  GATEWAY_FEE: "The online payment fee on your share of this order. Not charged when the customer paid cash.",
  SHOP_COUPON: "The discount your coupon gave the customer on your products. You fund it.",
  PLATFORM_DISCOUNT: "The customer saved this with Peace Nursery's coupon or points. Peace Nursery paid it: you still earn the full price.",
  COD_CASH: "Your delivery person kept this cash from the customer, so it comes off what Peace Nursery owes you.",
  WITHDRAWAL: "Peace Nursery paid you this from your wallet, at your request.",
  RECOVERY: "Taken back for a customer complaint on this delivery.",
  ADJUSTMENT: "A correction by Peace Nursery's finance team.",
  EARNING: "This delivery's earning, after commission and fees (older statement format).",
  TRANSFER: "Sent to your bank through Razorpay (older payout method).",
  REVERSAL: "A Razorpay transfer pulled back for a complaint (older payout method).",
};

/** WithdrawalRequest.status */
export const WITHDRAWAL_STATUSES = {
  REQUESTED: "REQUESTED",
  /** Finance agreed to it and is sending the money: the outlet can't cancel any more. */
  APPROVED: "APPROVED",
  PAID: "PAID",
  REJECTED: "REJECTED",
  CANCELLED: "CANCELLED",
} as const;

/** Requests still holding their amount: asked for, not yet paid or closed. */
export const OPEN_WITHDRAWALS: string[] = [WITHDRAWAL_STATUSES.REQUESTED, WITHDRAWAL_STATUSES.APPROVED];

export const WITHDRAWAL_STATUS_LABELS: Record<string, string> = {
  REQUESTED: "Waiting for approval",
  APPROVED: "Approved, being paid",
  PAID: "Paid",
  REJECTED: "Declined",
  CANCELLED: "Cancelled",
};

/** How Peace Nursery paid a withdrawal. Never a gateway. */
export const WITHDRAWAL_METHODS = {
  CASH: "Cash",
  BANK_TRANSFER: "Bank transfer",
  UPI: "UPI",
} as const;

/** What an outlet can ask the platform to change (ChangeRequest.kind). */
export const CHANGE_REQUEST_KINDS = {
  SERVICE_AREA: "SERVICE_AREA",
  OUTLET_PRODUCT_EDIT: "OUTLET_PRODUCT_EDIT",
  /** A new commission offer on a live outlet product (payload { percent }). */
  COMMISSION: "COMMISSION",
} as const;

/** Outlet roles an owner may hand to someone else. Ownership is not handed out here. */
export const ASSIGNABLE_OUTLET_ROLES = ["OUTLET_MANAGER", "OUTLET_STAFF", "RIDER"] as const;

/** Delivery.status (docs/MARKETPLACE_PLAN.md §7). */
export const DELIVERY_STATUSES = {
  AWAITING_PAYMENT: "AWAITING_PAYMENT",
  OFFERED: "OFFERED",
  ACCEPTED: "ACCEPTED",
  PREPARING: "PREPARING",
  READY: "READY",
  OUT_FOR_DELIVERY: "OUT_FOR_DELIVERY",
  SHIPPED: "SHIPPED",
  DELIVERED: "DELIVERED",
  /** Couldn't be handed over; the outlet retries or takes it back. */
  DELIVERY_FAILED: "DELIVERY_FAILED",
  ON_HOLD: "ON_HOLD",
  REJECTED: "REJECTED",
  CANCELLED: "CANCELLED",
} as const;

/** What a delivery's own outlet can see and work on. */
export const OPEN_DELIVERY_STATUSES = [
  "OFFERED",
  "ACCEPTED",
  "PREPARING",
  "READY",
  "OUT_FOR_DELIVERY",
  "SHIPPED",
  "DELIVERY_FAILED",
];

/** Customer-facing words for a delivery's status. */
export const DELIVERY_STATUS_LABELS: Record<string, string> = {
  AWAITING_PAYMENT: "Awaiting payment",
  OFFERED: "Confirming with the nursery",
  ACCEPTED: "Confirmed",
  PREPARING: "Being prepared",
  READY: "Packed",
  OUT_FOR_DELIVERY: "Out for delivery",
  SHIPPED: "Shipped",
  DELIVERED: "Delivered",
  DELIVERY_FAILED: "Delivery attempt failed",
  ON_HOLD: "Finding another nursery",
  REJECTED: "Moved to another nursery",
  CANCELLED: "Cancelled",
};

/** What a pickup calls the same statuses: nobody brings it, the customer collects. */
const PICKUP_STATUS_LABELS: Record<string, string> = { READY: "Ready to collect", DELIVERED: "Collected" };
export const deliveryStatusLabel = (d: { status: string; mode: string }) =>
  (d.mode === "PICKUP" ? PICKUP_STATUS_LABELS[d.status] : undefined) ?? DELIVERY_STATUS_LABELS[d.status] ?? d.status;
/** How it gets to the customer. */
export const deliveryWay = (mode: string) => (mode === "PICKUP" ? "Collects at the shop" : mode === "COURIER" ? "Courier" : "Local");

/**
 * How long an outlet has to accept an offered delivery — in business hours
 * (BUSINESS_HOURS_IST, every day), so an order placed at 11 pm lapses at
 * 11 am, not 1 am — and how long a delivery nobody could take waits for an
 * operator before it is cancelled and refunded (plain hours; plan §1.3).
 * Owner-to-confirm.
 *
 * Each outlet's own Outlet.openHour..closeHour count; BUSINESS_HOURS_IST is
 * the fallback for a delivery with no outlet.
 */
export const DELIVERY_OFFER_HOURS = 2;
export const BUSINESS_HOURS_IST = { open: 9, close: 19 } as const;

/**
 * Outlet quality (plan §10): 1 − upheld quality complaints ÷ deliveries over
 * the last QUALITY_WINDOW_DAYS. Scored only from QUALITY_MIN_DELIVERIES up;
 * below ALERT the platform is told, below SUSPEND a partner is suspended.
 * Owner-to-confirm.
 */
export const QUALITY_WINDOW_DAYS = 60;
export const QUALITY_MIN_DELIVERIES = 10;
export const QUALITY_ALERT_SCORE = 0.95;
export const QUALITY_SUSPEND_SCORE = 0.85;

/** What support can decide on a complaint (ReturnRequest.resolution). */
export const COMPLAINT_RESOLUTIONS = ["REPLACE", "REFUND", "PARTIAL", "REJECT"] as const;
export const COMPLAINT_REASONS = [
  "Damaged",
  "Dead or wilting on arrival",
  "Wrong item",
  "Missing item",
  "Not as described",
] as const;

/** Why an outlet turns an order down. Recorded on the delivery. */
export const DELIVERY_REJECT_REASONS = [
  "Out of stock",
  "Plant not in good condition",
  "Can't deliver on time",
  "Closed that day",
  "Other",
] as const;
export const DELIVERY_HOLD_HOURS = 24;
/**
 * A failed delivery the outlet neither sent again nor took back within this
 * many hours is taken back for it: stock back, customer refunded.
 */
export const FAILED_DELIVERY_MAX_HOURS = 48;

/** A customer can cancel a delivery themselves until the outlet starts packing it (plan §9.1). */
export const SELF_CANCELLABLE_DELIVERY_STATUSES: string[] = ["AWAITING_PAYMENT", "OFFERED", "ACCEPTED", "ON_HOLD"];

/** Why a rider (or the courier) couldn't hand a delivery over. */
export const DELIVERY_FAIL_REASONS = [
  "Customer not reachable",
  "Customer not at home",
  "Wrong or incomplete address",
  "Customer refused the order",
  "Couldn't collect payment",
  "Other",
] as const;

/** Wrong OTPs before the rider must use the photo fallback instead. */
export const DELIVERY_OTP_MAX_TRIES = 5;

/** Why a rider hands over with a photo instead of the OTP. */
export const DELIVERY_PROOF_REASONS = [
  "Customer can't find the OTP",
  "Left with family or security",
  "Too many wrong OTPs",
  "Other",
] as const;

export const SERVICE_AREA_MODES = {
  RADIUS: "RADIUS",
  MANUAL: "MANUAL",
  PINCODES: "PINCODES",
} as const;

/**
 * The one vocabulary for Order.status.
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

/** Customer-facing step labels. */
export const ORDER_STEP_LABELS: Record<string, string> = {
  PENDING: "Order Placed",
  CONFIRMED: "Confirmed",
  PROCESSING: "Processing",
  PACKED: "Packed",
  OUT_FOR_DELIVERY: "Out for Delivery",
  DELIVERED: "Delivered",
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
export const ORDER_STEP_DETAILS: Record<string, string> = {
  PENDING: "We have your order and are confirming payment.",
  CONFIRMED: "Payment confirmed. The nursery has been told.",
  PROCESSING: "Our growers are selecting and checking your plants.",
  PACKED: "Wrapped and boxed, waiting to leave the nursery.",
  OUT_FOR_DELIVERY: "On its way to you.",
  DELIVERED: "Handed over. Add it to My Plants for care reminders.",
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
 * A customer-facing label for any order status.
 *
 * Exists because the account pages were rendering the raw enum — a customer
 * was being shown "OUT_FOR_DELIVERY".
 */
export function orderStatusLabel(status: string, pickup = false): string {
  if (pickup && status === "DELIVERED") return "Collected";
  return ORDER_STEP_LABELS[status] ?? ORDER_EXIT_LABELS[status] ?? status;
}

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
  /** Doorstep photos when a delivery is handed over without the OTP. */
  PROOFS: "proofs",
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
  MEDIA_FOLDERS.PROOFS,
];

/** How long a presigned read URL stays valid. Long enough to load a page,
 *  short enough that a leaked link stops working quickly. */
export const SIGNED_READ_TTL_SECONDS = 15 * 60;

/** Ceiling per uploaded file, enforced before a presigned URL is issued. */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/** Real image/video types accepted by app/api/upload/route.ts. Anything
 * else (notably text/html, which would be stored-XSS on the public
 * bucket) is rejected before a signed URL is ever issued. Each type needs
 * an extension in EXT_TYPES (lib/storage.ts) — change both. */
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
  MARKET: "MARKET",
  OUTLET: "OUTLET",
  PINCODE: "PINCODE",
  CITY: "CITY",
  REGION: "REGION",
} as const;

export const DELIVERY_TIMEZONE = "Asia/Kolkata";

/**
 * "Arrives Thu 22 Oct" or "Arrives Thu 22 – Sat 24 Oct", counted in IST.
 *
 * Delivery promises are dates, never minutes or "2–4 days": a date is what a
 * customer plans around, and it is what the outlet commits to. Pure, so the
 * client and server render the same words.
 */
export function formatArrival(
  minDays: number,
  maxDays: number,
  now: Date = new Date()
): string {
  const day = (offset: number) =>
    new Date(now.getTime() + offset * 24 * 60 * 60 * 1000);
  const fmt = (d: Date, withMonth: boolean) =>
    new Intl.DateTimeFormat("en-IN", {
      timeZone: DELIVERY_TIMEZONE,
      weekday: "short",
      day: "numeric",
      ...(withMonth ? { month: "short" } : {}),
    }).format(d);
  const from = day(minDays);
  if (maxDays <= minDays) return `Arrives ${fmt(from, true)}`;
  const to = day(maxDays);
  const sameMonth =
    from.toLocaleString("en-IN", { timeZone: DELIVERY_TIMEZONE, month: "short" }) ===
    to.toLocaleString("en-IN", { timeZone: DELIVERY_TIMEZONE, month: "short" });
  return `Arrives ${fmt(from, !sameMonth)} – ${fmt(to, true)}`;
}

/** PENDING orders older than this hold their inventory reservation forever
 * unless released — see app/api/cron/release-reservations/route.ts and the
 * lazy sweep in lib/actions/orders.ts. */
export const RESERVATION_TIMEOUT_MINUTES = 15;
/** Orders one account may place per 10 minutes (lib/actions/orders.ts createOrder). */
export const ORDER_RATE_LIMIT = 10;
/** Orders one account may have open at once that are unpaid or cash on delivery. */
export const MAX_OPEN_UNPAID_ORDERS = 3;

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

/** Funnel events the storefront may send (app/api/events). Purchases come from paid orders. */
export const ANALYTICS_EVENTS = ["VIEW_ITEM", "ADD_TO_CART", "BEGIN_CHECKOUT"] as const;
export const ANALYTICS_RETENTION_DAYS = 180;

/** Content block types, named for what each looks like on the shop. */
export const CONTENT_TYPE_LABELS: Record<string, string> = {
  ANNOUNCEMENT: "Announcement",
  PROMO: "Promo",
  BANNER: "Banner",
  SECTION: "Section",
  HERO: "Hero",
};

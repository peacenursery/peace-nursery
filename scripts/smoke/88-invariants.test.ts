/**
 * Whole-database integrity checks.
 *
 * Every other tier proves the APP behaves correctly against a handful of
 * fixtures it made itself. This one asks a different question: is the data
 * the app has already produced — real dev-database rows, accumulated across
 * however many runs and however many manual pokes in Studio — actually
 * coherent? Pure Prisma reads. No HTTP, no actors, no writes. An invariant
 * here must hold over the WHOLE table, not just rows this suite created.
 *
 * A failure here may be pre-existing bad data rather than a live code path —
 * see each test's comment for what it implies. Nothing here is weakened to
 * make the suite green; a real violation is reported with the offending row
 * ids so it can be triaged, not hidden.
 */

import { test, expect, describe } from "bun:test";
import { prisma } from "@/lib/prisma";
import {
  ORDER_STATUSES,
  PAYMENT_STATUSES,
  PRODUCT_STATUSES,
  RULE_STATUSES,
  TICKET_STATUSES,
} from "@/lib/constants";
import { NS } from "../harness/env";

// ─── shared helpers ─────────────────────────────────────────────────────────

/** Money columns are Decimal(10,2). Prisma hands back Decimal instances, not
 * numbers — convert explicitly and never compare with `===`. */
function n(value: unknown): number {
  return Number(value);
}

/** One paise, in rupees — the unit every Order/OrderItem money column is
 * stored in. Tolerance for rounding drift, never for a real discrepancy. */
const PAISE = 0.01;
const EPS = 1e-9;

function within(a: number, b: number, tolerance = PAISE): boolean {
  return Math.abs(a - b) <= tolerance + EPS;
}

/** Caps how many offending ids get spelled out in a single assertion message
 * — enough for triage, not a table dump. */
function listIds(ids: string[], max = 20): string {
  if (ids.length <= max) return ids.join(", ");
  return `${ids.slice(0, max).join(", ")}, … (+${ids.length - max} more)`;
}

// Two status vocabularies this table doesn't get from lib/constants.ts — it
// has no exported const for either. Values are taken from the schema's own
// doc comments (prisma/schema.prisma) and cross-checked against every write
// site (lib/inventory-reservation.ts, lib/actions/returns.ts) rather than
// invented here.
const INVENTORY_STATUSES = ["RESERVED", "CAPTURED", "RELEASED"];
const RETURN_REQUEST_STATUSES = ["PENDING", "APPROVED", "REJECTED", "COMPLETED"];

// ─── 1. Order arithmetic ────────────────────────────────────────────────────

/**
 * lib/commerce/checkout.ts's real pipeline (grandTotal = afterPointsSubtotal
 * + finalDeliveryFee + tax, threaded back through afterCouponSubtotal and the
 * post-promotion subtotal) reduces to:
 *
 *   total = subtotal - promotionDiscount - couponDiscount - pointsDiscount
 *           + deliveryFee + tax
 *
 * Two columns that the naive reading of the Order table suggests belong in
 * that subtraction do NOT:
 *
 * - `deliveryDiscount` is purely a record of how much delivery was reduced by
 *   (lib/commerce/delivery.ts: `deliveryDiscount = baseDeliveryFee - finalFee`).
 *   The stored `deliveryFee` is already net of it — subtracting it again would
 *   double-count.
 * - `discount` is a schema column createOrder never populates (grep across
 *   lib/ turns up no write site) — it is always 0 today, but is included
 *   below anyway since it is semantically a discount and the column exists.
 */
test("1. order arithmetic: total = subtotal + deliveryFee + tax - discount - promotionDiscount - couponDiscount - pointsDiscount", async () => {
  const orders = await prisma.order.findMany({
    select: {
      id: true,
      subtotal: true,
      deliveryFee: true,
      discount: true,
      promotionDiscount: true,
      couponDiscount: true,
      pointsDiscount: true,
      tax: true,
      total: true,
    },
  });

  const violations: string[] = [];
  for (const o of orders) {
    const expected =
      n(o.subtotal) +
      n(o.deliveryFee) +
      n(o.tax) -
      n(o.discount) -
      n(o.promotionDiscount) -
      n(o.couponDiscount) -
      n(o.pointsDiscount);
    const actual = n(o.total);
    if (!within(expected, actual)) {
      violations.push(
        `order ${o.id}: expected total ${expected.toFixed(2)}, stored ${actual.toFixed(2)} (diff ${(actual - expected).toFixed(4)})`
      );
    }
  }

  expect(violations, `${violations.length} order(s) with arithmetic mismatch:\n${violations.join("\n")}`).toEqual([]);
});

// ─── 2. No negative money ───────────────────────────────────────────────────

test("2. no negative money anywhere", async () => {
  const violations: string[] = [];

  const orders = await prisma.order.findMany({
    select: {
      id: true,
      subtotal: true,
      deliveryFee: true,
      discount: true,
      promotionDiscount: true,
      couponDiscount: true,
      pointsDiscount: true,
      giftCardAmount: true,
      deliveryDiscount: true,
      tax: true,
      total: true,
    },
  });
  const orderMoneyFields = [
    "subtotal",
    "deliveryFee",
    "discount",
    "promotionDiscount",
    "couponDiscount",
    "pointsDiscount",
    "giftCardAmount",
    "deliveryDiscount",
    "tax",
    "total",
  ] as const;
  for (const o of orders) {
    for (const field of orderMoneyFields) {
      const value = n(o[field]);
      if (value < 0) violations.push(`Order ${o.id}.${field} = ${value}`);
    }
  }

  const items = await prisma.orderItem.findMany({
    select: { id: true, price: true, effectivePrice: true, unitDiscount: true, total: true },
  });
  const itemMoneyFields = ["price", "effectivePrice", "unitDiscount", "total"] as const;
  for (const item of items) {
    for (const field of itemMoneyFields) {
      const value = n(item[field]);
      if (value < 0) violations.push(`OrderItem ${item.id}.${field} = ${value}`);
    }
  }

  const giftCards = await prisma.giftCard.findMany({ select: { id: true, initialAmount: true } });
  for (const gc of giftCards) {
    if (n(gc.initialAmount) < 0) violations.push(`GiftCard ${gc.id}.initialAmount = ${n(gc.initialAmount)}`);
  }

  const payments = await prisma.payment.findMany({ select: { id: true, amount: true, refundedAmount: true } });
  for (const p of payments) {
    if (n(p.amount) < 0) violations.push(`Payment ${p.id}.amount = ${n(p.amount)}`);
    if (n(p.refundedAmount) < 0) violations.push(`Payment ${p.id}.refundedAmount = ${n(p.refundedAmount)}`);
  }

  const variants = await prisma.productVariant.findMany({
    select: { id: true, price: true, comparePrice: true, quickPrice: true, costPrice: true },
  });
  for (const v of variants) {
    if (n(v.price) < 0) violations.push(`ProductVariant ${v.id}.price = ${n(v.price)}`);
    if (v.comparePrice != null && n(v.comparePrice) < 0) violations.push(`ProductVariant ${v.id}.comparePrice = ${n(v.comparePrice)}`);
    if (v.quickPrice != null && n(v.quickPrice) < 0) violations.push(`ProductVariant ${v.id}.quickPrice = ${n(v.quickPrice)}`);
    if (v.costPrice != null && n(v.costPrice) < 0) violations.push(`ProductVariant ${v.id}.costPrice = ${n(v.costPrice)}`);
  }

  expect(violations, `${violations.length} negative money value(s):\n${violations.join("\n")}`).toEqual([]);
});

// ─── 3. Order items reconcile ───────────────────────────────────────────────

/**
 * As directed: sum(OrderItem.price × quantity) should equal the order's
 * subtotal. `OrderItem.price` is `item.variant.price` at order-creation time
 * (lib/actions/orders.ts) — the SAME source calculateCartPrices reads as
 * `basePrice` for STANDARD carts, so absent an active PRICE_RULE the two
 * should agree exactly.
 *
 * Two known ways this can legitimately diverge without being a live bug in
 * the arithmetic itself:
 *  - A PRICE_RULE (SET_PRICE/ADJUST_PRICE) moved effectivePrice away from
 *    basePrice — subtotal is built from effectivePrice, OrderItem.price is
 *    always the base price.
 *  - A QUICK-mode order: calculateCartPrices seeds basePrice from
 *    `item.quickPrice` when present (lib/commerce/pricing.ts), but
 *    OrderItem.price is unconditionally `item.variant.price` (the STANDARD
 *    price) regardless of commerceMode — so a variant with a distinct
 *    quickPrice will disagree by design, not by accident.
 */
test("3. order items reconcile: sum(OrderItem.price * quantity) = order.subtotal", async () => {
  const orders = await prisma.order.findMany({ select: { id: true, subtotal: true, commerceMode: true } });
  const items = await prisma.orderItem.findMany({ select: { orderId: true, price: true, quantity: true } });

  const sums = new Map<string, number>();
  for (const item of items) {
    sums.set(item.orderId, (sums.get(item.orderId) ?? 0) + n(item.price) * item.quantity);
  }

  const violations: string[] = [];
  for (const o of orders) {
    const sum = sums.get(o.id) ?? 0;
    const subtotal = n(o.subtotal);
    if (!within(sum, subtotal)) {
      violations.push(
        `order ${o.id} (${o.commerceMode}): sum(price*qty) ${sum.toFixed(2)} vs subtotal ${subtotal.toFixed(2)} (diff ${(sum - subtotal).toFixed(4)})`
      );
    }
  }

  expect(violations, `${violations.length} order(s) whose items don't reconcile:\n${violations.join("\n")}`).toEqual([]);
});

// ─── 4. Status vocabularies ─────────────────────────────────────────────────

describe("4. status vocabularies", () => {
  test("Order.status", async () => {
    const valid = new Set(Object.values(ORDER_STATUSES) as string[]);
    const rows = await prisma.order.findMany({ select: { id: true, status: true } });
    const bad = rows.filter((r) => !valid.has(r.status));
    expect(bad.map((r) => `${r.id}=${r.status}`), `${bad.length} order(s) with invalid status: ${listIds(bad.map((r) => `${r.id}=${r.status}`))}`).toEqual([]);
  });

  test("Order.inventoryStatus", async () => {
    const valid = new Set(INVENTORY_STATUSES);
    const rows = await prisma.order.findMany({ select: { id: true, inventoryStatus: true } });
    const bad = rows.filter((r) => !valid.has(r.inventoryStatus));
    expect(bad.map((r) => `${r.id}=${r.inventoryStatus}`), `${bad.length} order(s) with invalid inventoryStatus`).toEqual([]);
  });

  test("Payment.status", async () => {
    const valid = new Set(Object.values(PAYMENT_STATUSES) as string[]);
    const rows = await prisma.payment.findMany({ select: { id: true, status: true } });
    const bad = rows.filter((r) => !valid.has(r.status));
    expect(bad.map((r) => `${r.id}=${r.status}`), `${bad.length} payment(s) with invalid status`).toEqual([]);
  });

  test("SupportTicket.status", async () => {
    const valid = new Set(TICKET_STATUSES as readonly string[]);
    const rows = await prisma.supportTicket.findMany({ select: { id: true, status: true } });
    const bad = rows.filter((r) => !valid.has(r.status));
    expect(bad.map((r) => `${r.id}=${r.status}`), `${bad.length} support ticket(s) with invalid status`).toEqual([]);
  });

  test("ReturnRequest.status", async () => {
    const valid = new Set(RETURN_REQUEST_STATUSES);
    const rows = await prisma.returnRequest.findMany({ select: { id: true, status: true } });
    const bad = rows.filter((r) => !valid.has(r.status));
    expect(bad.map((r) => `${r.id}=${r.status}`), `${bad.length} return request(s) with invalid status`).toEqual([]);
  });

  test("Product.status", async () => {
    const valid = new Set(Object.values(PRODUCT_STATUSES) as string[]);
    const rows = await prisma.product.findMany({ select: { id: true, status: true } });
    const bad = rows.filter((r) => !valid.has(r.status));
    expect(bad.map((r) => `${r.id}=${r.status}`), `${bad.length} product(s) with invalid status`).toEqual([]);
  });

  test("CommerceRule.status", async () => {
    const valid = new Set(Object.values(RULE_STATUSES) as string[]);
    const rows = await prisma.commerceRule.findMany({ select: { id: true, status: true } });
    const bad = rows.filter((r) => !valid.has(r.status));
    expect(bad.map((r) => `${r.id}=${r.status}`), `${bad.length} commerce rule(s) with invalid status`).toEqual([]);
  });
});

// ─── 5. Gift cards ──────────────────────────────────────────────────────────

/**
 * Balance is derived exactly as lib/gift-cards.ts computes it:
 *   balancePaise = toPaise(initialAmount) + SUM(toPaise(transaction.amount))
 * where transaction.amount is signed rupees (negative = SPEND, positive =
 * REFUND). Every value here is already at 2-decimal rupee precision, so
 * Math.round-based paise conversion is exact — no tolerance needed.
 */
test("5. gift cards: derived balance is never negative and never exceeds initialAmount", async () => {
  const cards = await prisma.giftCard.findMany({
    select: {
      id: true,
      code: true,
      initialAmount: true,
      transactions: { select: { amount: true } },
    },
  });

  const violations: string[] = [];
  for (const card of cards) {
    const initialPaise = Math.round(n(card.initialAmount) * 100);
    const spentPaise = card.transactions.reduce((sum, t) => sum + Math.round(n(t.amount) * 100), 0);
    const balancePaise = initialPaise + spentPaise;

    if (balancePaise < 0) {
      violations.push(`GiftCard ${card.id} (${card.code}): balance ${balancePaise}p is negative`);
    }
    if (balancePaise > initialPaise) {
      violations.push(
        `GiftCard ${card.id} (${card.code}): balance ${balancePaise}p exceeds initialAmount ${initialPaise}p`
      );
    }
  }

  expect(violations, `${violations.length} gift card(s) with an impossible balance:\n${violations.join("\n")}`).toEqual([]);
});

// ─── 6. Loyalty ─────────────────────────────────────────────────────────────

/** Balance is SUM(delta) per lib/loyalty.ts::getPointsBalance. No user's
 * ledger should sum negative. */
test("6. loyalty: no user has a negative derived points balance", async () => {
  const rows = await prisma.pointsLedger.groupBy({
    by: ["userId"],
    _sum: { delta: true },
  });

  const negative = rows.filter((r) => (r._sum.delta ?? 0) < 0);
  expect(
    negative.map((r) => `${r.userId}=${r._sum.delta}`),
    `${negative.length} user(s) with a negative points balance: ${listIds(negative.map((r) => `${r.userId}=${r._sum.delta}`))}`
  ).toEqual([]);
});

// ─── 7. Inventory ───────────────────────────────────────────────────────────

test("7a. inventory: available and reserved are never negative", async () => {
  const rows = await prisma.inventory.findMany({ select: { id: true, variantId: true, available: true, reserved: true } });
  const violations: string[] = [];
  for (const r of rows) {
    if (r.available < 0) violations.push(`Inventory ${r.id} (variant ${r.variantId}) available=${r.available}`);
    if (r.reserved < 0) violations.push(`Inventory ${r.id} (variant ${r.variantId}) reserved=${r.reserved}`);
  }
  expect(violations, `${violations.length} negative inventory value(s):\n${violations.join("\n")}`).toEqual([]);
});

/**
 * `reserved` on Inventory should equal exactly the stock currently held by
 * orders whose inventoryStatus is RESERVED, per (variantId,
 * fulfilmentLocationId) — see lib/inventory-reservation.ts:
 *   - reserveOrderInventory increments `reserved` and writes the
 *     OrderStockMovement rows for a RESERVED order.
 *   - captureOrderInventory decrements `reserved` back out when the order
 *     moves to CAPTURED (stock already left `available` at reservation time).
 *   - releaseOrderInventory decrements `reserved` (from RESERVED) or leaves it
 *     alone (from CAPTURED, where it is already 0) when releasing.
 * So only movements attached to a still-RESERVED order should still be
 * counted in `reserved`.
 */
test("7b. inventory: reserved reconciles with orders currently holding stock (RESERVED + OrderStockMovement)", async () => {
  const reservedMovements = await prisma.orderStockMovement.findMany({
    where: { order: { inventoryStatus: "RESERVED" } },
    select: { variantId: true, fulfilmentLocationId: true, quantity: true, orderId: true },
  });

  const expected = new Map<string, number>();
  for (const m of reservedMovements) {
    const key = `${m.variantId}::${m.fulfilmentLocationId}`;
    expected.set(key, (expected.get(key) ?? 0) + m.quantity);
  }

  const inventories = await prisma.inventory.findMany({
    select: { id: true, variantId: true, fulfilmentLocationId: true, reserved: true },
  });

  const violations: string[] = [];
  const seen = new Set<string>();
  for (const inv of inventories) {
    const key = `${inv.variantId}::${inv.fulfilmentLocationId}`;
    seen.add(key);
    const expectedReserved = expected.get(key) ?? 0;
    if (inv.reserved !== expectedReserved) {
      violations.push(
        `Inventory ${inv.id} (variant ${inv.variantId} @ location ${inv.fulfilmentLocationId}): reserved=${inv.reserved}, but RESERVED orders' stock movements sum to ${expectedReserved}`
      );
    }
  }
  // Movements whose (variant, location) has no Inventory row at all — stock
  // reserved out of thin air.
  for (const [key, qty] of expected) {
    if (!seen.has(key)) {
      const [variantId, locationId] = key.split("::");
      violations.push(`variant ${variantId} @ location ${locationId}: RESERVED movements sum to ${qty} but no Inventory row exists`);
    }
  }

  expect(violations, `${violations.length} inventory reservation mismatch(es):\n${violations.join("\n")}`).toEqual([]);
});

// ─── 8. Referential sanity ──────────────────────────────────────────────────

test("8a. no OrderItem whose variant no longer exists", async () => {
  const items = await prisma.orderItem.findMany({ select: { id: true, orderId: true, variantId: true } });
  const variantIds = [...new Set(items.map((i) => i.variantId))];
  const existing = await prisma.productVariant.findMany({ where: { id: { in: variantIds } }, select: { id: true } });
  const existingSet = new Set(existing.map((v) => v.id));
  const orphans = items.filter((i) => !existingSet.has(i.variantId));

  expect(
    orphans.map((i) => `OrderItem ${i.id} (order ${i.orderId}) -> missing variant ${i.variantId}`),
    `${orphans.length} order item(s) pointing at a deleted variant`
  ).toEqual([]);
});

test("8b. no CartItem pointing at an inactive or absent variant", async () => {
  const items = await prisma.cartItem.findMany({ select: { id: true, cartId: true, variantId: true } });
  const variantIds = [...new Set(items.map((i) => i.variantId))];
  const variants = await prisma.productVariant.findMany({
    where: { id: { in: variantIds } },
    select: { id: true, isActive: true },
  });
  const variantMap = new Map(variants.map((v) => [v.id, v.isActive]));

  const bad: string[] = [];
  for (const item of items) {
    const isActive = variantMap.get(item.variantId);
    if (isActive === undefined) {
      bad.push(`CartItem ${item.id} (cart ${item.cartId}) -> missing variant ${item.variantId}`);
    } else if (!isActive) {
      bad.push(`CartItem ${item.id} (cart ${item.cartId}) -> inactive variant ${item.variantId}`);
    }
  }

  expect(bad, `${bad.length} cart item(s) pointing at an inactive/absent variant:\n${bad.join("\n")}`).toEqual([]);
});

test("8c. no UserRole pointing at a missing Role", async () => {
  const userRoles = await prisma.userRole.findMany({ select: { id: true, userId: true, roleId: true } });
  const roleIds = [...new Set(userRoles.map((ur) => ur.roleId))];
  const roles = await prisma.role.findMany({ where: { id: { in: roleIds } }, select: { id: true } });
  const roleSet = new Set(roles.map((r) => r.id));
  const orphans = userRoles.filter((ur) => !roleSet.has(ur.roleId));

  expect(
    orphans.map((ur) => `UserRole ${ur.id} (user ${ur.userId}) -> missing role ${ur.roleId}`),
    `${orphans.length} user role(s) pointing at a missing role`
  ).toEqual([]);
});

// ─── 9. Uniqueness the schema does not enforce ──────────────────────────────

/**
 * CouponCode.code is @unique, but that is a case-SENSITIVE unique index in
 * Postgres — "SAVE10" and "save10" can both exist. "Active" is read off the
 * owning CommerceRule.status, since CouponCode itself carries no status.
 */
test("9a. no two active coupon codes differ only by case", async () => {
  const coupons = await prisma.couponCode.findMany({
    select: { id: true, code: true, rule: { select: { status: true } } },
  });
  const active = coupons.filter((c) => c.rule.status === "ACTIVE");

  const byUpper = new Map<string, typeof active>();
  for (const c of active) {
    const key = c.code.toUpperCase();
    const list = byUpper.get(key);
    if (list) list.push(c);
    else byUpper.set(key, [c]);
  }

  const violations: string[] = [];
  for (const [key, list] of byUpper) {
    if (list.length > 1) {
      violations.push(`"${key}": ${list.map((c) => `${c.id}=${c.code}`).join(", ")}`);
    }
  }

  expect(violations, `${violations.length} case-collision group(s) among active coupons:\n${violations.join("\n")}`).toEqual([]);
});

test("9b. no product has more than one primary ProductMedia", async () => {
  const grouped = await prisma.productMedia.groupBy({
    by: ["productId"],
    where: { isPrimary: true },
    _count: { _all: true },
  });
  const dupes = grouped.filter((g) => g._count._all > 1);

  expect(
    dupes.map((d) => `product ${d.productId}: ${d._count._all} primary media rows`),
    `${dupes.length} product(s) with more than one isPrimary ProductMedia`
  ).toEqual([]);
});

// ─── 10. Orphaned test data ─────────────────────────────────────────────────

/**
 * Every row the harness creates is namespaced with NS ("pntest_"), on
 * whichever identifying string field that model has — see testId()/testEmail()
 * in scripts/harness/env.ts and the literal `${NS}...` / `testId(...)` calls
 * throughout scripts/smoke/*.ts. scripts/harness/session.ts's own
 * sweepNamespace()/countNamespaceRows() only ever check three of those fields
 * (User.email, Product.slug, CouponCode.code); this checks every identifying
 * field this suite is known to namespace, as a broader standing guard.
 * Case-insensitive because some call sites uppercase the id (coupon codes,
 * one order-number test in 80-authz-matrix.test.ts).
 */
test("10. no orphaned pntest_ rows left behind by an earlier run", async () => {
  const checks: Array<{ model: string; field: string; run: () => Promise<{ count: number; sampleIds: string[] }> }> = [
    { model: "User", field: "email", run: () => leak(prisma.user, "email") },
    { model: "User", field: "name", run: () => leak(prisma.user, "name") },
    { model: "Product", field: "slug", run: () => leak(prisma.product, "slug") },
    { model: "Product", field: "name", run: () => leak(prisma.product, "name") },
    { model: "ProductVariant", field: "sku", run: () => leak(prisma.productVariant, "sku") },
    { model: "ProductVariant", field: "name", run: () => leak(prisma.productVariant, "name") },
    { model: "Category", field: "slug", run: () => leak(prisma.category, "slug") },
    { model: "Category", field: "name", run: () => leak(prisma.category, "name") },
    { model: "Collection", field: "slug", run: () => leak(prisma.collection, "slug") },
    { model: "Collection", field: "name", run: () => leak(prisma.collection, "name") },
    { model: "Order", field: "orderNumber", run: () => leak(prisma.order, "orderNumber") },
    { model: "CouponCode", field: "code", run: () => leak(prisma.couponCode, "code") },
    { model: "GiftCard", field: "code", run: () => leak(prisma.giftCard, "code") },
    { model: "ServiceZone", field: "name", run: () => leak(prisma.serviceZone, "name") },
    { model: "CommerceRule", field: "name", run: () => leak(prisma.commerceRule, "name") },
    { model: "CommerceRule", field: "slug", run: () => leak(prisma.commerceRule, "slug") },
    { model: "SupportTicket", field: "subject", run: () => leak(prisma.supportTicket, "subject") },
    { model: "Address", field: "addressLine1", run: () => leak(prisma.address, "addressLine1") },
    { model: "Review", field: "comment", run: () => leak(prisma.review, "comment") },
    { model: "AuditLog", field: "action", run: () => leak(prisma.auditLog, "action") },
    { model: "AuditLog", field: "resource", run: () => leak(prisma.auditLog, "resource") },
  ];

  const violations: string[] = [];
  for (const check of checks) {
    const result = await check.run();
    if (result.count > 0) {
      violations.push(`${check.model}.${check.field}: ${result.count} row(s), e.g. ${listIds(result.sampleIds)}`);
    }
  }

  expect(violations, `${violations.length} field(s) with leftover ${NS} rows:\n${violations.join("\n")}`).toEqual([]);
});

/** Generic "does this string field contain the test namespace" leak check.
 * `delegate` is one of `prisma.<model>` — deliberately `any` because the set
 * of models checked above varies in shape (each has its own generated
 * Prisma delegate type) and this only ever touches `id` + one string field
 * via a plain `where`/`select` object, which every delegate accepts. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function leak(delegate: any, field: string): Promise<{ count: number; sampleIds: string[] }> {
  const where = { [field]: { contains: NS, mode: "insensitive" } };
  const count: number = await delegate.count({ where });
  if (count === 0) return { count: 0, sampleIds: [] };
  const rows: Array<{ id: string }> = await delegate.findMany({ where, select: { id: true }, take: 10 });
  return { count, sampleIds: rows.map((r) => r.id) };
}

"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { cache } from "react";
import { revalidatePath } from "next/cache";
import type { PaginationParams, PaginatedResult } from "@/lib/types";
import { invalidateOrders } from "@/lib/cache/invalidate";
import {
  ADMIN_ITEMS_PER_PAGE,
  COMMERCE_MODES,
  DELIVERY_ASSIGNABLE_STATUSES,
  ORDER_STATUSES,
} from "@/lib/constants";
import { requirePermission } from "@/lib/auth-guard";
import { createNotification } from "@/lib/actions/in-app-notifications";
import { createAuditLog } from "@/lib/actions/audit";
import {
  idSchema,
  parseOrThrow,
  safePageNumber,
  safeQueryString,
} from "@/lib/validation";
import {
  assignDeliverySchema,
  cancelOrderSchema,
  orderStatusSchema,
  parseCheckoutInput,
} from "@/lib/validation/checkout";
import {
  awardPointsForOrder,
  redeemPointsForOrder,
  reversePointsForOrder,
} from "@/lib/loyalty";
import {
  applicableGiftCardPaise,
  getGiftCardState,
  refundGiftCardForOrder,
  spendGiftCardForOrder,
} from "@/lib/gift-cards";
import { sendOrderConfirmationEmail, sendOrderStatusEmail } from "@/lib/email";
import { evaluateUserSegments } from "@/lib/segments";

/** Customer-facing wording for order states, so a notification reads like a
 *  sentence rather than an enum. */
const ORDER_STATUS_LABELS: Record<string, string> = {
  PENDING: "awaiting payment",
  CONFIRMED: "confirmed",
  PROCESSING: "being prepared",
  PACKED: "packed and ready",
  OUT_FOR_DELIVERY: "on its way",
  DELIVERED: "delivered",
  CANCELLED: "cancelled",
  REFUNDED: "refunded",
};

/** Sentence fragments completing "order PN1234 …" in the status email. */
const ORDER_STATUS_MESSAGES: Record<string, string> = {
  CONFIRMED: "is confirmed and we're getting it ready.",
  PROCESSING: "is being prepared for dispatch.",
  PACKED: "is packed and waiting to go out.",
  OUT_FOR_DELIVERY: "is on its way to you.",
  DELIVERED: "has been delivered. We hope it settles in well.",
  CANCELLED: "has been cancelled. Any payment will be refunded.",
  REFUNDED: "has been refunded.",
};
import {
  calculateCheckout,
  decimalToPaise,
  redeemCoupon,
  resolveLocationContext,
} from "@/lib/commerce";
import type { CommerceContext, CartItemContext } from "@/lib/commerce";
import {
  reserveOrderInventory,
  releaseOrderInventory,
  sweepStaleReservations,
} from "@/lib/inventory-reservation";

function generateOrderNumber(): string {
  const prefix = "PN";
  const timestamp = Date.now().toString(36).toUpperCase();
  const random = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `${prefix}${timestamp}${random}`;
}

export async function getOrders(
  params: PaginationParams & { status?: string; userId?: string; commerceMode?: string } = {}
) {
  await requirePermission("order", "read");
  const page = safePageNumber(params.page);
  const limit = Math.min(
    Math.max(
      1,
      typeof params.limit === "number" && Number.isFinite(params.limit)
        ? Math.trunc(params.limit)
        : ADMIN_ITEMS_PER_PAGE
    ),
    100
  );
  const search = safeQueryString(params.search);
  const statusValues = Object.values(ORDER_STATUSES) as string[];
  const status =
    typeof params.status === "string" && statusValues.includes(params.status)
      ? params.status
      : undefined;
  const commerceMode =
    typeof params.commerceMode === "string" &&
    (Object.values(COMMERCE_MODES) as string[]).includes(params.commerceMode)
      ? params.commerceMode
      : undefined;
  const userId =
    typeof params.userId === "string" && params.userId.length > 0
      ? parseOrThrow(idSchema, params.userId)
      : undefined;

  const where: Record<string, unknown> = {};
  if (status) where.status = status;
  if (userId) where.userId = userId;
  if (commerceMode) where.commerceMode = commerceMode;
  if (search) {
    where.OR = [
      { orderNumber: { contains: search, mode: "insensitive" } },
      { user: { name: { contains: search, mode: "insensitive" } } },
      { user: { email: { contains: search, mode: "insensitive" } } },
    ];
  }

  const [data, total] = await Promise.all([
    prisma.order.findMany({
      where,
      include: {
        user: { select: { id: true, name: true, email: true, image: true } },
        items: { include: { variant: true } },
        payments: true,
        _count: { select: { items: true } },
      },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.order.count({ where }),
  ]);

  return {
    data,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  } satisfies PaginatedResult<typeof data[number]>;
}

/** Admin-only — unscoped by user. Customer-facing code must use getOrderByIdForCustomer. */
export async function getOrderById(id: string) {
  await requirePermission("order", "read");
  const orderId = parseOrThrow(idSchema, id);
  return prisma.order.findUnique({
    where: { id: orderId },
    include: {
      user: true,
      address: true,
      items: {
        include: {
          variant: {
            include: { product: { include: { media: { take: 1 } } } },
          },
        },
      },
      payments: true,
    },
  });
}

export async function getUserOrders() {
  const session = await auth();
  if (!session?.user?.id) return [];

  return prisma.order.findMany({
    where: { userId: session.user.id },
    include: {
      items: {
        include: {
          variant: {
            include: { product: { include: { media: { take: 1 } } } },
          },
        },
      },
      payments: true,
    },
    orderBy: { createdAt: "desc" },
  });
}

export async function createOrder(raw: {
  addressId: string;
  commerceMode?: string;
  couponCode?: string;
  redeemPoints?: number;
  /** Gift card code to put towards the bill. A tender, not a discount. */
  giftCardCode?: string;
}) {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Not authenticated");
  const userId = session.user.id;
  const data = parseCheckoutInput(raw);

  const cart = await prisma.cart.findUnique({
    where: { userId },
    include: {
      items: {
        include: {
          variant: {
            include: {
              product: {
                include: {
                  categories: { select: { categoryId: true } },
                  collectionProducts: true,
                },
              },
            },
          },
        },
      },
    },
  });

  if (!cart || cart.items.length === 0) throw new Error("Cart is empty");

  // Best-effort lazy sweep: return stock held by stale PENDING reservations
  // before we try to reserve more, so a busy item doesn't look falsely
  // out-of-stock between cron runs. Never let a sweep failure block
  // checkout.
  //
  // Started here and awaited just before the reservation transaction rather
  // than run to completion first: it has to finish before stock is reserved,
  // not before the customer, address and segment lookups below.
  const sweep = sweepStaleReservations().catch((err) => {
    console.error("sweepStaleReservations failed (non-fatal):", err);
  });

  // Scope the address by userId, not just id — an address must belong to the
  // ordering customer, otherwise an order can ship to (and quote fees for)
  // another user's saved address (IDOR).
  //
  // Segments must match what buildCommerceContext computes for the cart.
  // Leaving them hardcoded to [] while the cart resolved real segments would
  // mean a VIP-only discount showed at checkout and then silently failed to
  // apply at order creation — the customer charged more than the page quoted.
  const [user, address, segments] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      include: { _count: { select: { orders: true } } },
    }),
    prisma.address.findFirst({
      where: { id: data.addressId, userId },
    }),
    evaluateUserSegments(userId),
  ]);
  if (!address) throw new Error("Address not found");

  const commerceMode = data.commerceMode ?? cart.commerceMode;

  // Order-time location resolution goes through the SAME resolver cart/checkout
  // uses (lib/commerce/location-context.ts), but seeded from the shipping
  // address — the real destination of the order — not the browsing cookie.
  const location = await resolveLocationContext(
    address.pincode,
    address.latitude ?? undefined,
    address.longitude ?? undefined
  );

  const cartItems: CartItemContext[] = cart.items.map((item) => ({
    variantId: item.variantId,
    productId: item.variant.productId,
    categoryIds: item.variant.product.categories.map((c) => c.categoryId),
    collectionIds: item.variant.product.collectionProducts.map((cp) => cp.collectionId),
    quantity: item.quantity,
    basePrice: decimalToPaise(item.variant.price),
    quickPrice: item.variant.quickPrice
      ? decimalToPaise(item.variant.quickPrice)
      : undefined,
    weight: item.variant.weight ? Number(item.variant.weight) : undefined,
    sku: item.variant.sku,
    productName: item.variant.product.name,
    variantName: item.variant.name,
  }));

  const rawSubtotal = cartItems.reduce(
    (sum, item) => sum + item.basePrice * item.quantity,
    0
  );

  const context: CommerceContext = {
    user: user
      ? {
          id: user.id,
          isNew: user._count.orders === 0,
          orderCount: user._count.orders,
          isFirstOrder: user._count.orders === 0,
          segments,
        }
      : undefined,
    cart: {
      items: cartItems,
      subtotal: rawSubtotal,
      totalQuantity: cartItems.reduce((sum, i) => sum + i.quantity, 0),
      commerceMode,
    },
    location,
    commerceMode,
    dateTime: new Date(),
    couponCode: data.couponCode,
    redeemPoints: data.redeemPoints,
  };

  const checkout = await calculateCheckout(context);

  // A gift card pays part of the bill; it does not change the bill. Resolve
  // it against the grand total AFTER every discount, and re-resolve it here
  // server-side rather than trusting whatever the checkout page displayed.
  let giftCardId: string | null = null;
  let giftCardPaise = 0;
  if (data.giftCardCode) {
    const state = await getGiftCardState(data.giftCardCode);
    if (!state || !state.usable) {
      throw new Error("That gift card can't be used. Check the code and try again.");
    }
    giftCardId = state.id;
    giftCardPaise = applicableGiftCardPaise(
      state.balancePaise,
      checkout.grandTotal
    );
  }

  const itemPricingMap = new Map(
    checkout.items.map((ip) => [ip.variantId, ip])
  );

  // Reserve inventory, create the order, and redeem the coupon (if any)
  // atomically: if any line item can't be reserved, or the coupon has hit
  // its usage/per-user limit, the throw rolls back the whole transaction —
  // no order, no partial reservation, and no orphaned redemption. This
  // keeps the order and its coupon redemption an all-or-nothing unit
  // instead of the old two-step (order commits, then redeemCoupon runs
  // separately and can strand a PENDING order holding reserved stock).
  //
  // (The stale-reservation sweep started earlier has to be done first.)
  await sweep;

  const order = await prisma.$transaction(async (tx) => {
    const reservation = await reserveOrderInventory(
      tx,
      commerceMode,
      cartItems.map((item) => ({
        variantId: item.variantId,
        quantity: item.quantity,
        productName: item.productName,
      })),
      location.fulfilmentLocationId
    );

    const createdOrder = await tx.order.create({
      data: {
        orderNumber: generateOrderNumber(),
        userId,
        addressId: data.addressId,
        commerceMode,
        subtotal: checkout.subtotal / 100,
        deliveryFee: checkout.deliveryFee / 100,
        promotionDiscount: checkout.promotionDiscount / 100,
        couponDiscount: checkout.couponDiscount / 100,
        pointsRedeemed: checkout.pointsRedeemed,
        pointsDiscount: checkout.pointsDiscount / 100,
        giftCardAmount: giftCardPaise / 100,
        deliveryDiscount: checkout.deliveryDiscount / 100,
        tax: checkout.tax / 100,
        total: checkout.grandTotal / 100,
        couponCode: checkout.couponCode ?? null,
        inventoryStatus: "RESERVED",
        items: {
          create: cart.items.map((item) => {
            const pricing = itemPricingMap.get(item.variantId);
            // lineTotal is the engine's promotion-adjusted figure for this
            // line; pricing.effectivePrice is only the PRICE_RULE result and
            // does not carry item-level PROMOTION_RULE discounts. Multiplying
            // effectivePrice by quantity therefore overstated the line
            // whenever an item promotion fired, so the order's line items
            // summed to more than its own subtotal minus promotionDiscount.
            // Derive both fields from lineTotal so they always reconcile.
            const lineTotalPaise = pricing
              ? pricing.lineTotal
              : decimalToPaise(item.variant.price) * item.quantity;
            const effectiveUnitPaise = Math.round(lineTotalPaise / item.quantity);
            return {
              variantId: item.variantId,
              name: `${item.variant.product.name} — ${item.variant.name}`,
              sku: item.variant.sku,
              price: item.variant.price,
              effectivePrice: effectiveUnitPaise / 100,
              unitDiscount: pricing ? pricing.discount / 100 : 0,
              quantity: item.quantity,
              total: lineTotalPaise / 100,
              fulfilmentLocationId:
                reservation.locationByOrderLine.get(item.variantId) ?? null,
            };
          }),
        },
        // What stock actually moved, which is not the same as what the
        // customer bought once bundles exist. capture/release read these.
        stockMovements: { create: reservation.movements },
        ruleSnapshots: {
          // rule.discountAmount is signed paise from the pricing engine
          // (lib/commerce/pricing.ts does effectivePrice -= discountAmount,
          // so a negative value is a surcharge). Store it as an unsigned
          // rupee magnitude plus an explicit isSurcharge flag rather than
          // persisting the raw sign, so the permanent audit record can't be
          // misread the way a bare negative "discount" would be. Mirrors the
          // explicit surcharge/discount direction introduced for the rule
          // editor and simulator in commit 1b4df09.
          create: checkout.appliedRules.map((rule) => ({
            ruleId: rule.ruleId,
            ruleName: rule.ruleName,
            ruleType: rule.ruleType,
            discountAmount: Math.abs(rule.discountAmount) / 100,
            isSurcharge: rule.discountAmount < 0,
            details: JSON.parse(JSON.stringify({
              action: rule.action,
              reason: rule.reason,
            })),
          })),
        },
      },
      include: { items: true, ruleSnapshots: true },
    });

    if (checkout.couponCode) {
      await redeemCoupon(
        tx,
        checkout.couponCode,
        userId,
        createdOrder.id,
        checkout.couponDiscount
      );
    }

    // Same transaction as the order, the reservation and the coupon: an
    // order discounted with points that were never debited would be free
    // money, so the debit either commits with the order or not at all.
    if (checkout.pointsRedeemed > 0) {
      await redeemPointsForOrder(
        tx,
        userId,
        createdOrder.id,
        checkout.pointsRedeemed
      );
    }

    // Same transaction again: a gift card is bearer stored value, so the same
    // code really can be spent from two places at once. The debit re-checks
    // the balance under a per-card lock and rolls the order back if it lost.
    if (giftCardId && giftCardPaise > 0) {
      await spendGiftCardForOrder(
        tx,
        giftCardId,
        userId,
        createdOrder.id,
        giftCardPaise
      );
    }

    return createdOrder;
  });

  await prisma.cartItem.deleteMany({ where: { cartId: cart.id } });

  // Deliberately outside the transaction and after the cart is cleared: the
  // order is already durable, and sendOrderConfirmationEmail never throws, so
  // a mail failure cannot undo a paid-for order.
  const recipient = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, name: true },
  });
  if (recipient?.email) {
    await sendOrderConfirmationEmail({
      to: recipient.email,
      customerName: recipient.name,
      orderNumber: order.orderNumber,
      orderId: order.id,
      total: Number(order.total),
      deliveryFee: Number(order.deliveryFee),
      discount:
        Number(order.promotionDiscount) + Number(order.couponDiscount),
      items: order.items.map((item) => ({
        name: item.name,
        variantName: item.sku,
        quantity: item.quantity,
        lineTotal: Number(item.total),
      })),
    });
  }

  revalidatePath("/cart");
  invalidateOrders(order.id);
  return order;
}

export async function updateOrderStatus(id: string, status: string) {
  await requirePermission("order", "update");
  const orderId = parseOrThrow(idSchema, id);
  // Allowlist the write. Without this the column accepted any string, which
  // is how PACKED/SHIPPED once leaked in from the Quick Ops board and left
  // the customer timeline unable to locate the order's step.
  const nextStatus = parseOrThrow(orderStatusSchema, status);

  const previous = await prisma.order.findUnique({
    where: { id: orderId },
    select: { status: true, deliveredAt: true },
  });
  if (!previous) throw new Error("Order not found");

  const order = await prisma.order.update({
    where: { id: orderId },
    data: {
      status: nextStatus,
      // Stamp once. Re-entering DELIVERED (an operator correcting a status
      // back and forth) must not move the delivery time.
      ...(nextStatus === ORDER_STATUSES.DELIVERED && !previous.deliveredAt
        ? { deliveredAt: new Date() }
        : {}),
      // Append-only history, which is what puts a real time beside each step
      // of the customer's tracking timeline. Written only when the status
      // actually changed, so re-saving the same status does not add a row.
      ...(previous.status !== nextStatus
        ? { statusEvents: { create: { status: nextStatus } } }
        : {}),
    },
  });

  // Points are earned on delivery, not on payment: a refunded or undelivered
  // order should never have paid out. awardPointsForOrder is idempotent
  // through a unique (orderId, reason) constraint, so re-marking an order
  // DELIVERED cannot credit it twice.
  if (nextStatus === ORDER_STATUSES.DELIVERED) {
    await awardPointsForOrder(order.id);
    // Cash on delivery: the rider collected it at the door.
    await prisma.payment.updateMany({
      where: { orderId: order.id, method: "COD", status: "PENDING" },
      data: { status: "CAPTURED" },
    });
  }
  // A refund takes back what the order earned and returns what it spent.
  if (nextStatus === ORDER_STATUSES.REFUNDED) {
    await reversePointsForOrder(order.id);
    // Gift-card value goes back on the card, not to the payment method — it
    // never came from the payment method in the first place.
    await refundGiftCardForOrder(order.id);
  }

  // A status change is the operator action most worth being able to trace
  // later — "who marked this delivered, and when" is the first question
  // asked about a disputed order.
  await createAuditLog({
    action: "STATUS_CHANGED",
    resource: "order",
    resourceId: order.id,
    oldData: { status: previous.status },
    newData: { status: nextStatus },
  });

  // The customer, not the admin performing the change, is the recipient.
  // createNotification swallows its own failures — a notification that fails
  // to record must not undo a status change that already committed.
  const statusLabel = ORDER_STATUS_LABELS[nextStatus] ?? nextStatus.toLowerCase();

  await createNotification({
    userId: order.userId,
    type: "ORDER_UPDATE",
    title: `Order ${order.orderNumber} is ${statusLabel}`,
    message: `We'll keep you posted as it moves along.`,
    link: `/account/orders/${order.id}`,
  });

  const recipient = await prisma.user.findUnique({
    where: { id: order.userId },
    select: { email: true, name: true },
  });
  if (recipient?.email) {
    await sendOrderStatusEmail({
      to: recipient.email,
      customerName: recipient.name,
      orderNumber: order.orderNumber,
      orderId: order.id,
      statusLabel,
      message: ORDER_STATUS_MESSAGES[nextStatus] ?? `is now ${statusLabel}.`,
    });
  }

  invalidateOrders(orderId);
  return order;
}

/**
 * Record who is delivering an order.
 *
 * Deliberately free text rather than a Rider table: there is no rider app,
 * no accounts and no dispatch flow — an operator types who took it out and
 * moves the status by hand. Clearing the name clears the whole assignment
 * rather than leaving a stale phone number attached.
 *
 * The customer is told only once the order is actually on its way; being
 * given a courier's number for a parcel still sitting in the store invites
 * calls nobody can answer.
 */
export async function assignDelivery(
  orderId: string,
  data: { assignee: string | null; phone?: string | null; notes?: string | null }
) {
  await requirePermission("order", "update");
  const id = parseOrThrow(idSchema, orderId);
  const fields = parseOrThrow(assignDeliverySchema, data ?? {});
  const assignee = fields.assignee;

  const order = await prisma.order.update({
    where: { id },
    data: {
      deliveryAssignee: assignee,
      deliveryAssigneePhone: assignee ? fields.phone ?? null : null,
      deliveryNotes: assignee ? fields.notes ?? null : null,
      deliveryAssignedAt: assignee ? new Date() : null,
    },
  });

  await createAuditLog({
    action: assignee ? "UPDATED" : "DELETED",
    resource: "order",
    resourceId: order.id,
    newData: { deliveryAssignee: assignee, deliveryAssigneePhone: order.deliveryAssigneePhone },
  });

  if (assignee && DELIVERY_ASSIGNABLE_STATUSES.includes(order.status)) {
    // The title has to match reality: assignment can happen while the order
    // is still being packed, and telling someone it is "out for delivery"
    // when it hasn't left is the kind of thing that generates support
    // tickets rather than preventing them.
    const onTheWay = order.status === ORDER_STATUSES.OUT_FOR_DELIVERY;
    await createNotification({
      userId: order.userId,
      type: "ORDER_UPDATE",
      title: onTheWay
        ? `${order.orderNumber} is out for delivery`
        : `${order.orderNumber} has a delivery partner`,
      message: fields.phone
        ? `${assignee} is bringing it — ${fields.phone}`
        : `${assignee} is bringing it over.`,
      link: `/account/orders/${order.id}`,
    });
  }

  invalidateOrders(id);
  return order;
}

export async function getOrderCount() {
  await requirePermission("order", "read");
  return prisma.order.count();
}

export async function getOrderByIdForCustomer(id: string) {
  // Memoised per request: the order and return pages call this from both
  // generateMetadata and the page body, and the load is six queries.
  return loadOrderForCustomer(id);
}

const loadOrderForCustomer = cache(async (id: string) => {
  const session = await auth();
  if (!session?.user?.id) return null;

  return prisma.order.findFirst({
    where: { id, userId: session.user.id },
    include: {
      address: true,
      items: {
        include: {
          variant: {
            include: { product: { include: { media: { take: 1 } } } },
          },
        },
      },
      payments: true,
      returnRequests: true,
      // Oldest first, so the timeline can take the FIRST time each status was
      // reached and a later correction cannot rewrite what the customer was
      // already told.
      statusEvents: { orderBy: { createdAt: "asc" } },
    },
  });
});

export async function cancelOrder(orderId: string, reason: string) {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Not authenticated");
  const parsed = parseOrThrow(cancelOrderSchema, { orderId, reason });

  const order = await prisma.order.findFirst({
    where: { id: parsed.orderId, userId: session.user.id },
  });

  if (!order) throw new Error("Order not found");
  if (!["PENDING", "CONFIRMED"].includes(order.status)) {
    throw new Error("Order cannot be cancelled at this stage");
  }

  const updated = await prisma.order.update({
    where: { id: parsed.orderId },
    data: {
      status: "CANCELLED",
      cancelledAt: new Date(),
      cancellationReason: parsed.reason,
      statusEvents: { create: { status: "CANCELLED" } },
    },
  });

  // Idempotent: no-ops if this order's inventory was already released
  // (e.g. a stale-reservation sweep beat the customer to it).
  await releaseOrderInventory(parsed.orderId);

  invalidateOrders(parsed.orderId);
  return updated;
}

export async function getRecentOrders(limit = 5) {
  await requirePermission("order", "read");
  const take = Math.min(
    Math.max(1, typeof limit === "number" && Number.isFinite(limit) ? Math.trunc(limit) : 5),
    50
  );
  return prisma.order.findMany({
    include: {
      user: { select: { name: true, email: true } },
      _count: { select: { items: true } },
    },
    orderBy: { createdAt: "desc" },
    take,
  });
}


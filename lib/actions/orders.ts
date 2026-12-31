"use server";

import { randomInt } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import { auth } from "@/lib/auth";
import { cache } from "react";
import { revalidatePath } from "next/cache";
import type { PaginationParams, PaginatedResult } from "@/lib/types";
import { invalidateOrders } from "@/lib/cache/invalidate";
import {
  ACCOUNT_ITEMS_PER_PAGE,
  ADMIN_ITEMS_PER_PAGE,
  ORDER_STATUSES,
  SELF_CANCELLABLE_DELIVERY_STATUSES,
} from "@/lib/constants";
import { generateOrderNumber, refuseTooManyOrders } from "@/lib/order-rules";
import { requirePermission } from "@/lib/auth-guard";
import {
  idSchema,
  pageSlice,
  parseOrThrow,
  safePageNumber,
  safeQueryString,
} from "@/lib/validation";
import {
  cancelOrderSchema,
  orderStatusSchema,
  parseCheckoutInput,
  splitCouponCodes,
} from "@/lib/validation/checkout";
import { redeemPointsForOrder } from "@/lib/loyalty";
import {
  applicableGiftCardPaise,
  getGiftCardState,
  spendGiftCardForOrder,
} from "@/lib/gift-cards";
import { evaluateUserSegments } from "@/lib/segments";

import {
  calculateCheckout,
  decimalToPaise,
  redeemCoupon,
  resolveLocationContext,
} from "@/lib/commerce";
import type { CommerceContext } from "@/lib/commerce";
import { CART_ITEMS_INCLUDE, toCartItemContexts } from "@/lib/cart-context";
import { resolveCoverage } from "@/lib/coverage";
import { cartRouteLines, deliveryGroupsFor } from "@/lib/cart-context";
import { codAllowed, route } from "@/lib/routing";
import { applyOrderStatus, releaseOrderBenefits } from "@/lib/order-status";
import { categoryRatesOf, resolveTerms } from "@/lib/commission";
import { closeUnpaidCheckout } from "@/lib/confirm-payment";
import { cancelDelivery, cancelOrderDeliveries, reserveForDelivery } from "@/lib/deliveries";
import {
  releaseOrderInventory,
  sweepStaleReservations,
  cancelUnpaidOrder,
} from "@/lib/inventory-reservation";
import { UserError } from "@/lib/user-error";

export async function getOrders(
  params: PaginationParams & { status?: string; userId?: string } = {}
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

  const userId =
    typeof params.userId === "string" && params.userId.length > 0
      ? parseOrThrow(idSchema, params.userId)
      : undefined;

  const where: Record<string, unknown> = {};
  if (status) where.status = status;
  if (userId) where.userId = userId;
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
        // Who is sending each part, and how far along: the list's Outlet column.
        deliveries: {
          select: { id: true, status: true, updatedAt: true, outlet: { select: { id: true, name: true } } },
          orderBy: { createdAt: "asc" },
        },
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

/** The signed-in customer's orders, newest first. `page` given: that page only (ACCOUNT_ITEMS_PER_PAGE). */
export async function getUserOrders(page?: number) {
  const session = await auth();
  if (!session?.user?.id) return [];
  const slice = page === undefined ? undefined : pageSlice(page, ACCOUNT_ITEMS_PER_PAGE);

  return prisma.order.findMany({
    skip: slice?.skip,
    take: slice?.take,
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
      deliveries: { select: { mode: true } },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
}

export async function createOrder(raw: {
  addressId: string;
  couponCode?: string;
  redeemPoints?: number;
  /** Gift card code to put towards the bill. A tender, not a discount. */
  giftCardCode?: string;
  /** The total the customer was shown, in rupees. */
  expectedTotal?: number;
  paymentMethod?: "ONLINE" | "COD";
}) {
  const session = await auth();
  if (!session?.user?.id) throw new UserError("Not authenticated");
  const userId = session.user.id;
  const data = parseCheckoutInput(raw);

  await refuseTooManyOrders(userId);

  const cart = await prisma.cart.findUnique({
    where: { userId },
    include: { items: { include: CART_ITEMS_INCLUDE } },
  });

  if (!cart || cart.items.length === 0) throw new UserError("Cart is empty");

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
  if (!address) throw new UserError("Address not found");

  // Order-time location resolution goes through the SAME resolver cart/checkout
  // uses (lib/commerce/location-context.ts), but seeded from the shipping
  // address — the real destination of the order — not the browsing cookie.
  const lat = address.latitude ?? undefined;
  const lng = address.longitude ?? undefined;
  const [location, coverage] = await Promise.all([
    resolveLocationContext(address.pincode, lat, lng),
    resolveCoverage(address.pincode, lat, lng),
  ]);

  const cartItems = await toCartItemContexts(cart.items, location.marketId);

  // Where each line comes from, decided once for the shipping address: the
  // deliveries priced below are the deliveries created and reserved.
  const plan = await route(cartRouteLines(cart.items, cartItems), coverage);
  if (plan.unavailable.length > 0) {
    const first = plan.unavailable[0];
    throw new UserError(`${first.productName}: ${first.reason}. Remove it from your cart to place the order.`);
  }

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
    },
    location,
    dateTime: new Date(),
    ...splitCouponCodes(data.couponCode),
    redeemPoints: data.redeemPoints,
    deliveryGroups: deliveryGroupsFor(plan),
  };

  const checkout = await calculateCheckout(context);

  // Never charge a total the customer didn't see: a price, a fee or an offer
  // that moved since checkout opened sends them back to look (plan E2).
  if (
    data.expectedTotal !== undefined &&
    Math.round(data.expectedTotal * 100) !== checkout.grandTotal
  ) {
    throw new UserError(
      `PRICE_CHANGED: Your total is now ₹${(checkout.grandTotal / 100).toLocaleString("en-IN")}. Check it and place the order again.`
    );
  }
  if (data.paymentMethod === "COD" && !codAllowed(coverage, plan, checkout.grandTotal / 100)) {
    throw new UserError("Cash on delivery isn't available for this order. Pay online instead.");
  }

  // A gift card pays part of the bill; it does not change the bill. Resolve
  // it against the grand total AFTER every discount, and re-resolve it here
  // server-side rather than trusting whatever the checkout page displayed.
  let giftCardId: string | null = null;
  let giftCardPaise = 0;
  if (data.giftCardCode) {
    const state = await getGiftCardState(data.giftCardCode);
    if (!state || !state.usable) {
      throw new UserError("That gift card can't be used. Check the code and try again.");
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
    const createdOrder = await tx.order.create({
      data: {
        orderNumber: generateOrderNumber(),
        deliveryOtp: String(randomInt(0, 10_000)).padStart(4, "0"),
        userId,
        addressId: data.addressId,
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
        shopCouponCodes: checkout.shopCouponCodes ?? [],
        inventoryStatus: "RESERVED",
        ruleSnapshots: {
          // rule.discountAmount is signed paise from the pricing engine
          // (lib/commerce/pricing.ts does effectivePrice -= discountAmount,
          // so a negative value is a surcharge). Store it as an unsigned
          // rupee magnitude plus an explicit isSurcharge flag rather than
          // persisting the raw sign, so the permanent audit record can't be
          // misread the way a bare negative "discount" would be.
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
    });

    // One delivery per outlet the router chose, each reserving its own lines
    // at its own outlet. No outlet sees it until it is paid for.
    for (const group of plan.groups) {
      const delivery = await tx.delivery.create({
        data: {
          orderId: createdOrder.id,
          outletId: group.outlet.id,
          mode: group.mode,
          fee: (checkout.deliveries?.find((d) => d.key === group.outlet.id)?.fee ?? 0) / 100,
          etaDaysMin: group.outlet.etaDaysMin,
          etaDaysMax: group.outlet.etaDaysMax,
        },
      });
      const lines = cart.items.filter((item) => group.variantIds.includes(item.variantId));
      await tx.orderItem.createMany({
        data: lines.map((item) => {
          const pricing = itemPricingMap.get(item.variantId);
          // lineTotal is the engine's promotion-adjusted figure for this
          // line; pricing.effectivePrice is only the PRICE_RULE result and
          // does not carry item-level PROMOTION_RULE discounts. Derive both
          // fields from lineTotal so they always reconcile. The market price
          // the engine started from, not the national one on the variant:
          // it is what the customer saw and paid.
          const unitPricePaise =
            pricing?.basePrice ?? decimalToPaise(item.variant.price);
          const lineTotalPaise = pricing
            ? pricing.lineTotal
            : unitPricePaise * item.quantity;
          const effectiveUnitPaise = Math.round(lineTotalPaise / item.quantity);
          return {
            orderId: createdOrder.id,
            variantId: item.variantId,
            name: `${item.variant.product.name} — ${item.variant.name}`,
            sku: item.variant.sku,
            price: unitPricePaise / 100,
            effectivePrice: effectiveUnitPaise / 100,
            unitDiscount: pricing ? pricing.discount / 100 : 0,
            quantity: item.quantity,
            total: lineTotalPaise / 100,
            outletId: group.outlet.id,
            deliveryId: delivery.id,
            kind: item.variant.product.kind,
            // A shop's own coupon on this line: that shop funds it, and
            // settlement takes it off the shop's wallet (SHOP_COUPON).
            outletDiscount: (checkout.couponLineDiscounts?.[item.variantId] ?? 0) / 100,
            // The commission it sells under, frozen now: changing a product's
            // terms later never reprices an order already taken.
            commissionTerms:
              resolveTerms(item.variant.product, categoryRatesOf(item.variant.product.categories)) ?? Prisma.DbNull,
          };
        }),
      });
      await reserveForDelivery(tx, {
        orderId: createdOrder.id,
        deliveryId: delivery.id,
        outletId: group.outlet.id,
        captured: false,
        lines: lines.map((item) => ({
          variantId: item.variantId,
          quantity: item.quantity,
          productName: item.variant.product.name,
        })),
      });
    }

    // One redemption per code used — Peace Nursery's and each shop's — each
    // with what it took off, so limits and reports count them separately.
    for (const applied of checkout.couponsApplied ?? []) {
      await redeemCoupon(tx, applied.code, userId, createdOrder.id, applied.discount);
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

    return tx.order.findUniqueOrThrow({
      where: { id: createdOrder.id },
      include: { items: true },
    });
  });

  await prisma.cartItem.deleteMany({ where: { cartId: cart.id } });

  // The confirmation email goes when the order is confirmed (paid, or cash
  // on delivery), not here: an unpaid order may never be (announceConfirmedOrder).

  revalidatePath("/cart");
  invalidateOrders(order.id);
  return order;
}

export async function updateOrderStatus(id: string, status: string) {
  await requirePermission("order", "update");
  const orderId = parseOrThrow(idSchema, id);
  // Allowlist the write. Without this the column accepted any string, which
  // is how PACKED/SHIPPED once leaked in and left the customer timeline
  // unable to locate the order's step.
  const nextStatus = parseOrThrow(orderStatusSchema, status);
  const before = await prisma.order.findUnique({ where: { id: orderId }, select: { status: true, deliveries: { select: { status: true } } } });
  if (!before) throw new UserError("Order not found");
  if (before.status === ORDER_STATUSES.CANCELLED || before.status === ORDER_STATUSES.REFUNDED) {
    throw new UserError("This order is closed, so its status can't change");
  }
  // Pending means unpaid: a paid order put back there would be cancelled without a refund.
  if (nextStatus === ORDER_STATUSES.PENDING) throw new UserError("An order can't go back to unpaid");
  // This only ever changed the word: the customer was told, and no money moved.
  if (nextStatus === ORDER_STATUSES.REFUNDED) {
    throw new UserError("Refund it with \"Cancel and refund\" on its delivery, or from its complaint, so the money really goes back");
  }
  if (nextStatus === ORDER_STATUSES.CANCELLED && before.deliveries.some((d) => d.status === "OUT_FOR_DELIVERY" || d.status === "DELIVERED")) {
    throw new UserError("Part of this order has already left. Cancel what hasn't from its delivery, and use a complaint for the rest.");
  }
  await applyOrderStatus(orderId, nextStatus);
  // An operator cancelling by hand stops its deliveries too, or an outlet
  // would go on preparing an order the customer was told is cancelled.
  if (nextStatus === ORDER_STATUSES.CANCELLED) await cancelOrderDeliveries(orderId, "Cancelled by Peace Nursery");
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
      deliveries: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          status: true,
          mode: true,
          etaDaysMin: true,
          etaDaysMax: true,
          trackingNumber: true,
          courierName: true,
          deliveredAt: true,
          failReason: true,
          // The customer's own OTP for a drop on the road; the page shows it
          // only while the rider is on the way.
          otp: true,
          outlet: { select: { name: true, addressLine1: true, city: true } },
          riderId: true,
          rider: { select: { name: true, phone: true } },
        },
      },
      refunds: {
        where: { status: { in: ["PROCESSED", "PENDING", "FAILED"] } },
        select: { id: true, amount: true, status: true },
      },
      // Oldest first, so the timeline can take the FIRST time each status was
      // reached and a later correction cannot rewrite what the customer was
      // already told.
      statusEvents: { orderBy: { createdAt: "asc" } },
    },
  });
});

export async function cancelOrder(orderId: string, reason: string) {
  const session = await auth();
  if (!session?.user?.id) throw new UserError("Not authenticated");
  const parsed = parseOrThrow(cancelOrderSchema, { orderId, reason });

  const order = await prisma.order.findFirst({
    where: { id: parsed.orderId, userId: session.user.id },
    include: { deliveries: { select: { status: true } } },
  });

  if (!order) throw new UserError("Order not found");
  if (order.status === "PENDING" && (await cancelUnpaidOrder(order.id, parsed.reason))) {
    invalidateOrders(order.id);
    return;
  }
  // Paid (perhaps just now). Until every outlet that still has a part of it starts packing (plan §9.1).
  const closed = ["CANCELLED", "REJECTED"];
  const open = order.deliveries.filter((d) => !closed.includes(d.status));
  if (
    ["CANCELLED", "REFUNDED", "DELIVERED"].includes(order.status) ||
    open.some((d) => !SELF_CANCELLABLE_DELIVERY_STATUSES.includes(d.status))
  ) {
    throw new UserError("Part of this order is already being packed, so it can't be cancelled whole any more");
  }

  // The outlets stop, the stock goes back, and a paid order is refunded —
  // each delivery only while it's still cancellable, since an outlet may
  // start packing between the check above and here.
  await cancelOrderDeliveries(parsed.orderId, "You cancelled the order", session.user.id, SELF_CANCELLABLE_DELIVERY_STATUSES);
  const stillOpen = await prisma.delivery.count({
    where: { orderId: parsed.orderId, status: { notIn: [...closed, "DELIVERED"] } },
  });
  if (stillOpen > 0) {
    invalidateOrders(parsed.orderId);
    throw new UserError("A nursery started packing part of it just now. The rest is cancelled and refunded.");
  }

  const won = await prisma.order.updateMany({
    where: { id: parsed.orderId, status: { notIn: ["CANCELLED", "REFUNDED", "DELIVERED"] } },
    data: { status: "CANCELLED", cancelledAt: new Date(), cancellationReason: parsed.reason },
  });
  if (won.count > 0) {
    await prisma.orderStatusEvent.create({ data: { orderId: parsed.orderId, status: "CANCELLED" } });
    await releaseOrderBenefits(parsed.orderId);
    await closeUnpaidCheckout(parsed.orderId);
  }
  // Idempotent: no-ops if this order's inventory was already released
  // (e.g. a stale-reservation sweep beat the customer to it).
  await releaseOrderInventory(parsed.orderId);

  invalidateOrders(parsed.orderId);
}

/**
 * Cancel one delivery of an order (a split order's other parcels carry on)
 * until its outlet starts packing it. A paid one is refunded its lines and fee.
 */
export async function cancelMyDelivery(orderId: string, deliveryId: string, reason: string) {
  const session = await auth();
  if (!session?.user?.id) throw new UserError("Not authenticated");
  const parsed = parseOrThrow(cancelOrderSchema, { orderId, reason });
  const id = parseOrThrow(idSchema, deliveryId);

  const delivery = await prisma.delivery.findFirst({
    where: { id, orderId: parsed.orderId, order: { userId: session.user.id } },
    select: { status: true, order: { select: { status: true, payments: { select: { status: true, method: true } } } } },
  });
  if (!delivery) throw new UserError("Order not found");
  // The checkout still asks for the whole order, this part included.
  if (delivery.order.status === "PENDING") throw new UserError("This order isn't paid for yet. Cancel the whole order and place a new one.");
  if (!SELF_CANCELLABLE_DELIVERY_STATUSES.includes(delivery.status)) {
    throw new UserError("The nursery has started packing this one, so it can't be cancelled");
  }
  const paid = delivery.order.payments.some((p) => p.status === "CAPTURED" || p.method === "COD");
  const done = await cancelDelivery(id, `You cancelled it (${parsed.reason})`, session.user.id, paid, SELF_CANCELLABLE_DELIVERY_STATUSES);
  if (!done) throw new UserError("The nursery has started packing this one, so it can't be cancelled");
  invalidateOrders(parsed.orderId);
}

export async function getRecentOrders(limit = 5) {
  await requirePermission("order", "read");
  const take = Math.min(
    Math.max(1, typeof limit === "number" && Number.isFinite(limit) ? Math.trunc(limit) : 5),
    50
  );
  return prisma.order.findMany({
    include: {
      user: { select: { id: true, name: true, email: true } },
      _count: { select: { items: true } },
    },
    orderBy: { createdAt: "desc" },
    take,
  });
}


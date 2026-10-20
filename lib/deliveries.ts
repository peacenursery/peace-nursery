import "server-only";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { resolveCoverage, type Coverage, type OutletRef } from "@/lib/coverage";
import { reserveOrderInventory } from "@/lib/inventory-reservation";
import { route, type RouteLine } from "@/lib/routing";
import { applyOrderStatus } from "@/lib/order-status";
import { createNotification } from "@/lib/notify";
import { issueRefund, linesValuePaise } from "@/lib/refunds";
import { toPaise } from "@/lib/commerce/money";
import { invalidateOrders } from "@/lib/cache/invalidate";
import {
  DELIVERY_HOLD_HOURS,
  DELIVERY_OFFER_HOURS,
  DELIVERY_STATUSES as S,
  ORDER_STATUSES,
  PRODUCT_KINDS,
  formatArrival,
} from "@/lib/constants";

/**
 * The life of a delivery after the order is placed (docs/MARKETPLACE_PLAN.md
 * §6.5, §7). Not server actions: the outlet panel, the admin and the cron
 * call these after their own guards.
 *
 *   AWAITING_PAYMENT ─paid─▶ OFFERED ─accept─▶ ACCEPTED → PREPARING → READY
 *       → OUT_FOR_DELIVERY (own riders) | SHIPPED (courier) → DELIVERED
 *
 *   OFFERED ─reject / no answer─▶ REJECTED: outlet-product lines are dropped
 *   and refunded (nobody else sells them); platform lines move to an ON_HOLD
 *   delivery and are offered to the next outlet the router finds. Nobody →
 *   they wait ON_HOLD for an operator, then are cancelled and refunded.
 *
 * Every transition is a conditional update on the current status, so an
 * accept racing a timeout, or two clicks, can only ever win once.
 */

type Tx = Prisma.TransactionClient;

const hoursFromNow = (hours: number) => new Date(Date.now() + hours * 60 * 60 * 1000);

/** The way forward from each status an outlet works through. */
const NEXT: Record<string, string[]> = {
  [S.ACCEPTED]: [S.PREPARING],
  [S.PREPARING]: [S.READY],
  [S.READY]: [S.OUT_FOR_DELIVERY, S.SHIPPED],
  [S.OUT_FOR_DELIVERY]: [S.DELIVERED],
  [S.SHIPPED]: [S.DELIVERED],
};

const LINE_INCLUDE = {
  variant: {
    select: {
      isBundle: true,
      product: { select: { name: true, kind: true, ownerOutletId: true, deliveryRestriction: true } },
    },
  },
} satisfies Prisma.OrderItemInclude;

type LineRow = Prisma.OrderItemGetPayload<{ include: typeof LINE_INCLUDE }>;

function toRouteLines(items: LineRow[]): RouteLine[] {
  return items.map((i) => ({
    variantId: i.variantId,
    quantity: i.quantity,
    isBundle: i.variant.isBundle,
    unitPrice: toPaise(Number(i.price)),
    productName: i.variant.product.name,
    product: i.variant.product,
  }));
}

async function coverageFor(orderId: string): Promise<Coverage | null> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { address: { select: { pincode: true, latitude: true, longitude: true } } },
  });
  const a = order?.address;
  return a ? resolveCoverage(a.pincode, a.latitude ?? undefined, a.longitude ?? undefined) : null;
}

/** Everyone at an outlet who works its orders. */
async function notifyOutletTeam(outletId: string, title: string, message: string, link: string) {
  const members = await prisma.membership.findMany({
    where: {
      outletId,
      role: { rolePermissions: { some: { permission: { resource: "outlet_order", action: "read" } } } },
    },
    select: { userId: true },
  });
  for (const userId of new Set(members.map((m) => m.userId))) {
    await createNotification({ userId, type: "ORDER_UPDATE", title, message, link });
  }
}

async function notifyCustomer(orderId: string, title: string, message: string) {
  const order = await prisma.order.findUnique({ where: { id: orderId }, select: { userId: true } });
  if (!order) return;
  await createNotification({
    userId: order.userId,
    type: "ORDER_UPDATE",
    title,
    message,
    link: `/account/orders/${orderId}`,
  });
}

/**
 * Take stock for some lines at one outlet, inside the caller's transaction,
 * and record it against the delivery. A paid order's stock is taken straight
 * out (its reservation was captured at payment); an unpaid one is reserved.
 * Throws, naming the item, when the outlet no longer has it.
 */
export async function reserveForDelivery(
  tx: Tx,
  input: {
    orderId: string;
    deliveryId: string;
    outletId: string;
    captured: boolean;
    lines: Array<{ variantId: string; quantity: number; productName: string }>;
  }
) {
  const { movements } = await reserveOrderInventory(
    tx,
    input.lines.map((l) => ({ ...l, sources: [input.outletId] }))
  );
  if (input.captured) {
    for (const m of movements) {
      await tx.inventory.updateMany({
        where: { variantId: m.variantId, outletId: m.outletId },
        data: { reserved: { decrement: m.quantity } },
      });
    }
  }
  await tx.orderStockMovement.createMany({
    data: movements.map((m) => ({ ...m, orderId: input.orderId, deliveryId: input.deliveryId })),
  });
}

/** Give back what a delivery holds, by how far the order's stock got. */
async function releaseDeliveryStock(tx: Tx, deliveryId: string, inventoryStatus: string) {
  const moves = await tx.orderStockMovement.findMany({ where: { deliveryId } });
  for (const m of moves) {
    if (inventoryStatus === "RELEASED") continue;
    await tx.inventory.updateMany({
      where: { variantId: m.variantId, outletId: m.outletId },
      data:
        inventoryStatus === "RESERVED"
          ? { available: { increment: m.quantity }, reserved: { decrement: m.quantity } }
          : { available: { increment: m.quantity } },
    });
  }
  await tx.orderStockMovement.deleteMany({ where: { deliveryId } });
}

/**
 * The order's status follows its deliveries: all delivered → DELIVERED, any
 * on the road → OUT_FOR_DELIVERY, and so on; nothing left → CANCELLED.
 * Unpaid and already-closed orders are left alone.
 */
export async function syncOrderStatus(orderId: string) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { status: true, deliveries: { select: { status: true } } },
  });
  if (!order || order.deliveries.length === 0) return;
  if (([ORDER_STATUSES.PENDING, ORDER_STATUSES.CANCELLED, ORDER_STATUSES.REFUNDED] as string[]).includes(order.status)) {
    return;
  }

  const live = order.deliveries.map((d) => d.status).filter((s) => s !== S.REJECTED && s !== S.CANCELLED);
  const any = (...statuses: string[]) => live.some((s) => statuses.includes(s));
  const next =
    live.length === 0
      ? ORDER_STATUSES.CANCELLED
      : live.every((s) => s === S.DELIVERED)
        ? ORDER_STATUSES.DELIVERED
        : any(S.OUT_FOR_DELIVERY, S.SHIPPED, S.DELIVERED)
          ? ORDER_STATUSES.OUT_FOR_DELIVERY
          : any(S.READY)
            ? ORDER_STATUSES.PACKED
            : any(S.PREPARING)
              ? ORDER_STATUSES.PROCESSING
              : ORDER_STATUSES.CONFIRMED;
  if (next !== order.status) await applyOrderStatus(orderId, next);
}

/** Payment confirmed: offer every delivery to its outlet. Safe to call twice. */
export async function offerDeliveries(orderId: string) {
  const waiting = await prisma.delivery.findMany({
    where: { orderId, status: S.AWAITING_PAYMENT },
    select: { id: true, outletId: true, order: { select: { orderNumber: true } } },
  });
  for (const d of waiting) {
    const won = await prisma.delivery.updateMany({
      where: { id: d.id, status: S.AWAITING_PAYMENT },
      data: { status: S.OFFERED, offerExpiresAt: hoursFromNow(DELIVERY_OFFER_HOURS) },
    });
    if (won.count === 0 || !d.outletId) continue;
    await announceOffer(d.outletId, d.order.orderNumber);
  }
}

async function announceOffer(outletId: string, orderNumber: string) {
  const outlet = await prisma.outlet.findUnique({ where: { id: outletId }, select: { slug: true } });
  if (!outlet) return;
  await notifyOutletTeam(
    outletId,
    `New order ${orderNumber}`,
    `Accept it within ${DELIVERY_OFFER_HOURS} hours or it goes to another nursery.`,
    `/outlet/${outlet.slug}/orders`
  );
}

/** The outlet says yes. Only while the offer stands. */
export async function acceptDelivery(deliveryId: string, outletId: string) {
  const won = await prisma.delivery.updateMany({
    where: { id: deliveryId, outletId, status: S.OFFERED, offerExpiresAt: { gt: new Date() } },
    data: { status: S.ACCEPTED, acceptedAt: new Date() },
  });
  if (won.count === 0) throw new Error("This order is no longer waiting for you");
  await afterChange(deliveryId);
}

/** The outlet moves an accepted delivery one step on. */
export async function advanceDelivery(
  deliveryId: string,
  outletId: string,
  to: string,
  tracking?: { trackingNumber: string; courierName?: string }
) {
  const delivery = await prisma.delivery.findFirst({
    where: { id: deliveryId, outletId },
    select: { status: true, mode: true },
  });
  if (!delivery) throw new Error("Order not found");
  if (!NEXT[delivery.status]?.includes(to)) throw new Error("That step isn't next for this order");
  if (to === S.SHIPPED && delivery.mode !== "COURIER") throw new Error("Only courier orders are shipped");
  if (to === S.OUT_FOR_DELIVERY && delivery.mode === "COURIER") throw new Error("Courier orders are shipped, with a tracking number");
  if (to === S.SHIPPED && !tracking?.trackingNumber) throw new Error("Add the courier's tracking number");

  const won = await prisma.delivery.updateMany({
    where: { id: deliveryId, outletId, status: delivery.status },
    data: {
      status: to,
      ...(to === S.DELIVERED ? { deliveredAt: new Date() } : {}),
      ...(to === S.SHIPPED ? { trackingNumber: tracking!.trackingNumber, courierName: tracking!.courierName } : {}),
    },
  });
  if (won.count === 0) throw new Error("Someone else just updated this order");
  await afterChange(deliveryId);
}

async function afterChange(deliveryId: string) {
  const d = await prisma.delivery.findUnique({ where: { id: deliveryId }, select: { orderId: true } });
  if (!d) return;
  await syncOrderStatus(d.orderId);
  invalidateOrders(d.orderId);
}

/**
 * The outlet said no, or let the offer lapse, or an operator moved it.
 * Returns false when the delivery had already moved on (lost the race).
 */
export async function rejectDelivery(
  deliveryId: string,
  reason: string,
  actorId: string | null,
  fromStatuses: string[] = [S.OFFERED]
): Promise<boolean> {
  const closed = await prisma.$transaction(async (tx) => {
    const won = await tx.delivery.updateMany({
      where: { id: deliveryId, status: { in: fromStatuses } },
      data: { status: S.REJECTED, closeReason: reason, closedBy: actorId },
    });
    if (won.count === 0) return null;

    const delivery = await tx.delivery.findUniqueOrThrow({
      where: { id: deliveryId },
      include: {
        items: { where: { cancelledAt: null }, include: LINE_INCLUDE },
        order: { select: { inventoryStatus: true } },
      },
    });
    await releaseDeliveryStock(tx, deliveryId, delivery.order.inventoryStatus);

    const dropped = delivery.items.filter((i) => i.kind === PRODUCT_KINDS.OUTLET);
    const moving = delivery.items.filter((i) => i.kind !== PRODUCT_KINDS.OUTLET);
    if (dropped.length > 0) {
      await tx.orderItem.updateMany({
        where: { id: { in: dropped.map((i) => i.id) } },
        data: { cancelledAt: new Date() },
      });
    }

    let holdId: string | null = null;
    if (moving.length > 0) {
      const hold = await tx.delivery.create({
        data: {
          orderId: delivery.orderId,
          mode: delivery.mode,
          status: S.ON_HOLD,
          // The fee travels with the lines: the bill never changes because
          // an outlet said no.
          fee: delivery.fee,
          etaDaysMin: delivery.etaDaysMin,
          etaDaysMax: delivery.etaDaysMax,
          holdExpiresAt: hoursFromNow(DELIVERY_HOLD_HOURS),
        },
      });
      await tx.orderItem.updateMany({
        where: { id: { in: moving.map((i) => i.id) } },
        data: { deliveryId: hold.id, outletId: null },
      });
      holdId = hold.id;
    }
    return { delivery, dropped, holdId };
  });
  if (!closed) return false;

  const { delivery, dropped, holdId } = closed;
  if (dropped.length > 0) {
    const order = await prisma.order.findUniqueOrThrow({
      where: { id: delivery.orderId },
      select: { total: true, deliveryFee: true, items: { select: { id: true, total: true } } },
    });
    const amountPaise =
      linesValuePaise(order, order.items, dropped.map((i) => i.id)) +
      (holdId ? 0 : toPaise(Number(delivery.fee)));
    await issueRefund({
      orderId: delivery.orderId,
      deliveryId,
      amountPaise,
      reason: `Nursery couldn't fulfil: ${reason}`,
    });
    const seller = delivery.outletId
      ? (await prisma.outlet.findUnique({ where: { id: delivery.outletId }, select: { name: true } }))?.name
      : null;
    await notifyCustomer(
      delivery.orderId,
      `${seller ?? "The nursery"} couldn't send ${dropped.map((i) => i.variant.product.name).join(", ")}`,
      `₹${(amountPaise / 100).toLocaleString("en-IN")} is on its way back to you. Refunds take 5–7 working days to show.`
    );
  }

  if (holdId) {
    const tried = await prisma.delivery.findMany({
      where: { orderId: delivery.orderId, status: S.REJECTED, outletId: { not: null } },
      select: { outletId: true },
    });
    await rerouteHeld(holdId, tried.map((t) => t.outletId!), delivery.etaDaysMax);
  }

  await afterChange(deliveryId);
  return true;
}

/**
 * Offer an ON_HOLD delivery's lines to whoever the router finds now. Lines
 * nobody can take stay on hold, for an operator.
 */
async function rerouteHeld(holdId: string, exclude: string[], previousEtaMax: number) {
  const hold = await prisma.delivery.findUnique({
    where: { id: holdId },
    include: { items: { where: { cancelledAt: null }, include: LINE_INCLUDE } },
  });
  if (!hold || hold.status !== S.ON_HOLD) return;
  const coverage = await coverageFor(hold.orderId);
  if (!coverage) return;

  const plan = await route(toRouteLines(hold.items), coverage, exclude);
  for (const group of plan.groups) {
    const lines = hold.items.filter((i) => group.variantIds.includes(i.variantId));
    await offerHeldLines(holdId, group.outlet, group.mode, lines).catch((error) => {
      // Sold out between routing and reserving: those lines stay on hold.
      console.warn("[deliveries] re-route reservation failed", holdId, error);
    });
  }

  const after = await prisma.delivery.findUnique({ where: { id: holdId }, select: { status: true } });
  const names = hold.items.map((i) => i.variant.product.name).join(", ");
  if (after?.status === S.ON_HOLD) {
    await notifyCustomer(
      hold.orderId,
      `Finding another nursery for ${names}`,
      "The nursery we picked couldn't send it. We're arranging it from another one and will tell you the new date."
    );
  } else {
    const later = plan.groups.find((g) => g.outlet.etaDaysMax > previousEtaMax);
    if (later) {
      await notifyCustomer(
        hold.orderId,
        `New delivery date for ${names}`,
        `It now ${formatArrival(later.outlet.etaDaysMin, later.outlet.etaDaysMax).replace(/^Arrives/, "arrives")}. The price you paid stays the same.`
      );
    }
  }
}

/**
 * Hand some (or all) of an ON_HOLD delivery's lines to one outlet: take its
 * stock, and offer it. All lines → the hold delivery itself becomes the
 * offer (keeping its fee); some → they move to a new delivery.
 */
async function offerHeldLines(holdId: string, outlet: OutletRef, mode: "LOCAL" | "COURIER", lines: LineRow[]) {
  const order = await prisma.$transaction(async (tx) => {
    const hold = await tx.delivery.findUniqueOrThrow({
      where: { id: holdId },
      include: {
        items: { where: { cancelledAt: null }, select: { id: true } },
        order: { select: { id: true, orderNumber: true, inventoryStatus: true } },
      },
    });
    if (hold.status !== S.ON_HOLD) throw new Error("No longer on hold");

    const all = lines.length === hold.items.length;
    const offer = {
      outletId: outlet.id,
      mode,
      status: S.OFFERED,
      etaDaysMin: outlet.etaDaysMin,
      etaDaysMax: outlet.etaDaysMax,
      offerExpiresAt: hoursFromNow(DELIVERY_OFFER_HOURS),
      holdExpiresAt: null,
    };
    const target = all
      ? await tx.delivery.update({ where: { id: holdId }, data: offer })
      : await tx.delivery.create({ data: { ...offer, orderId: hold.orderId, fee: 0 } });

    await tx.orderItem.updateMany({
      where: { id: { in: lines.map((l) => l.id) } },
      data: { deliveryId: target.id, outletId: outlet.id },
    });
    await reserveForDelivery(tx, {
      orderId: hold.orderId,
      deliveryId: target.id,
      outletId: outlet.id,
      captured: hold.order.inventoryStatus === "CAPTURED",
      lines: lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity, productName: l.name })),
    });
    return hold.order;
  });
  await announceOffer(outlet.id, order.orderNumber);
}

/**
 * An operator gives an ON_HOLD delivery to an outlet they chose, or moves a
 * live one (not yet on the road) to another outlet. The outlet must reach
 * the customer's address. Outlet-product lines can't move: only their own
 * outlet sells them.
 */
export async function assignDelivery(deliveryId: string, outletId: string, actorId: string) {
  const delivery = await prisma.delivery.findUnique({
    where: { id: deliveryId },
    include: { items: { where: { cancelledAt: null }, include: LINE_INCLUDE } },
  });
  if (!delivery) throw new Error("Delivery not found");
  if (delivery.outletId === outletId) throw new Error("It is already with that outlet");
  if (delivery.items.some((i) => i.kind === PRODUCT_KINDS.OUTLET)) {
    throw new Error("Outlet products can only come from their own outlet");
  }

  const coverage = await coverageFor(delivery.orderId);
  const outlet = coverage
    ? (coverage.local.find((o) => o.id === outletId) ?? coverage.courier.find((o) => o.id === outletId))
    : undefined;
  if (!outlet) throw new Error(`That outlet doesn't deliver to ${coverage?.pincode ?? "this address"}`);
  const mode = coverage!.local.some((o) => o.id === outletId) ? "LOCAL" : "COURIER";

  let holdId = deliveryId;
  if (delivery.status !== S.ON_HOLD) {
    // Close it the way a rejection would, so the stock goes back and the
    // lines land on hold; then give them to the chosen outlet.
    const moved = await rejectDeliveryForOverride(deliveryId, actorId);
    if (!moved) throw new Error("This delivery can't be moved any more");
    holdId = moved;
  }
  const hold = await prisma.delivery.findUniqueOrThrow({
    where: { id: holdId },
    include: { items: { where: { cancelledAt: null }, include: LINE_INCLUDE } },
  });
  await offerHeldLines(holdId, outlet, mode, hold.items);
  await afterChange(holdId);
}

/** Close a live delivery for an operator override, moving its lines to hold. */
async function rejectDeliveryForOverride(deliveryId: string, actorId: string): Promise<string | null> {
  return prisma.$transaction(async (tx) => {
    const won = await tx.delivery.updateMany({
      where: { id: deliveryId, status: { in: [S.OFFERED, S.ACCEPTED, S.PREPARING, S.READY] } },
      data: { status: S.REJECTED, closeReason: "Moved by Peace Nursery", closedBy: actorId },
    });
    if (won.count === 0) return null;
    const d = await tx.delivery.findUniqueOrThrow({
      where: { id: deliveryId },
      include: { order: { select: { inventoryStatus: true } }, items: { where: { cancelledAt: null }, select: { id: true } } },
    });
    await releaseDeliveryStock(tx, deliveryId, d.order.inventoryStatus);
    const hold = await tx.delivery.create({
      data: {
        orderId: d.orderId,
        mode: d.mode,
        status: S.ON_HOLD,
        fee: d.fee,
        etaDaysMin: d.etaDaysMin,
        etaDaysMax: d.etaDaysMax,
        holdExpiresAt: hoursFromNow(DELIVERY_HOLD_HOURS),
      },
    });
    await tx.orderItem.updateMany({
      where: { id: { in: d.items.map((i) => i.id) } },
      data: { deliveryId: hold.id, outletId: null },
    });
    return hold.id;
  });
}

/**
 * Cancel a delivery that hasn't left: give its stock back, drop its lines
 * and — for a paid order — refund them and its fee.
 */
export async function cancelDelivery(deliveryId: string, reason: string, actorId: string | null, refund = true) {
  const closed = await prisma.$transaction(async (tx) => {
    const won = await tx.delivery.updateMany({
      where: {
        id: deliveryId,
        status: { in: [S.AWAITING_PAYMENT, S.OFFERED, S.ACCEPTED, S.PREPARING, S.READY, S.ON_HOLD] },
      },
      data: { status: S.CANCELLED, closeReason: reason, closedBy: actorId },
    });
    if (won.count === 0) return null;
    const d = await tx.delivery.findUniqueOrThrow({
      where: { id: deliveryId },
      include: {
        order: { select: { inventoryStatus: true } },
        items: { where: { cancelledAt: null }, select: { id: true, variant: { select: { product: { select: { name: true } } } } } },
      },
    });
    await releaseDeliveryStock(tx, deliveryId, d.order.inventoryStatus);
    await tx.orderItem.updateMany({
      where: { id: { in: d.items.map((i) => i.id) } },
      data: { cancelledAt: new Date() },
    });
    return d;
  });
  if (!closed) return false;

  if (refund) {
    const order = await prisma.order.findUniqueOrThrow({
      where: { id: closed.orderId },
      select: { total: true, deliveryFee: true, items: { select: { id: true, total: true } } },
    });
    const amountPaise =
      linesValuePaise(order, order.items, closed.items.map((i) => i.id)) + toPaise(Number(closed.fee));
    await issueRefund({ orderId: closed.orderId, deliveryId, amountPaise, reason });
    await notifyCustomer(
      closed.orderId,
      `${closed.items.map((i) => i.variant.product.name).join(", ")} cancelled`,
      `${reason}. ₹${(amountPaise / 100).toLocaleString("en-IN")} is on its way back to you.`
    );
  }
  await afterChange(deliveryId);
  return true;
}

/**
 * Cancel every delivery of an order that hasn't left. The order itself is
 * moved by the caller; refunds follow only when the order was paid.
 */
export async function cancelOrderDeliveries(orderId: string, reason: string, actorId: string | null = null) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { deliveries: { select: { id: true } }, payments: { select: { status: true, method: true } } },
  });
  if (!order) return;
  const paid = order.payments.some((p) => p.status === "CAPTURED" || p.method === "COD");
  for (const d of order.deliveries) await cancelDelivery(d.id, reason, actorId, paid);
}

/**
 * The clock: offers nobody answered are rejected (and re-routed); holds
 * nobody resolved are cancelled and refunded. Run by cron and, best-effort,
 * whenever an outlet or an operator opens their orders.
 */
export async function expireDeliveryDeadlines(limit = 25) {
  const now = new Date();
  const [lapsed, stale] = await Promise.all([
    prisma.delivery.findMany({
      where: { status: S.OFFERED, offerExpiresAt: { lt: now } },
      select: { id: true },
      take: limit,
    }),
    prisma.delivery.findMany({
      where: { status: S.ON_HOLD, holdExpiresAt: { lt: now } },
      select: { id: true },
      take: limit,
    }),
  ]);
  for (const d of lapsed) await rejectDelivery(d.id, "No answer in time", null);
  for (const d of stale) await cancelDelivery(d.id, "No nursery could send it in time", null);
  return { lapsed: lapsed.length, cancelled: stale.length };
}

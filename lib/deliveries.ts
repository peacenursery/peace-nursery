import "server-only";
import { logStock, STOCK_MOVE_KINDS } from "@/lib/stock-ledger";
import { randomInt, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";
import {
  cancelCashfreeLink,
  cashfreeLinkPaidOrder,
  cashfreeOrderPaid,
  cashfreeUpiQr,
  createCashfreeLink,
  createCashfreeOrder,
  getCashfreeLink,
  getCashfreeOrder,
  paiseOf,
  terminateCashfreeOrder,
} from "@/lib/cashfree";
import type { Prisma } from "@/generated/prisma/client";
import { resolveCoverage, takingOrders, type Coverage, type OutletRef } from "@/lib/coverage";
import { termsFromJson } from "@/lib/commission";
import { reserveOrderInventory } from "@/lib/inventory-reservation";
import { route, type RouteLine } from "@/lib/routing";
import { applyOrderStatus } from "@/lib/order-status";
import { createNotification, notifyOutletTeam, notifyStaff } from "@/lib/notify";
import { issueRefund, linesValuePaise } from "@/lib/refunds";
import { formatINR, toPaise } from "@/lib/commerce/money";
import { invalidateOrders } from "@/lib/cache/invalidate";
import { isRiderAt } from "@/lib/outlet-guard";
import { rateLimit } from "@/lib/rate-limit";
import { settleDelivery } from "@/lib/settlement";
import { addBusinessHours } from "@/lib/datetime";
import { sendOrderUpdate, type OrderUpdateEvent } from "@/lib/order-updates";
import { sendWhatsAppOtp } from "@/lib/phone-otp";
import {
  BUSINESS_HOURS_IST,
  DELIVERY_HOLD_HOURS,
  DELIVERY_OFFER_HOURS,
  DELIVERY_OTP_MAX_TRIES,
  DELIVERY_STATUSES as S,
  FAILED_DELIVERY_MAX_HOURS,
  ORDER_STATUSES,
  OUTLET_STATUSES,
  OUTLET_TYPES,
  PRODUCT_KINDS,
  formatArrival,
} from "@/lib/constants";
import { UserError } from "@/lib/user-error";

/**
 * The life of a delivery after the order is placed (docs/MARKETPLACE_PLAN.md
 * §6.5, §7). Not server actions: the outlet panel, the admin and the cron
 * call these after their own guards.
 *
 *   AWAITING_PAYMENT ─paid─▶ OFFERED ─accept─▶ ACCEPTED → PREPARING → READY
 *       → OUT_FOR_DELIVERY (rider; DELIVERED only with the customer's OTP
 *         or a doorstep photo, and the cash if it's COD)
 *       | SHIPPED (courier, AWB) → DELIVERED
 *   OUT_FOR_DELIVERY | SHIPPED ─couldn't hand over─▶ DELIVERY_FAILED
 *       → READY (try again) | CANCELLED (back at the outlet, refunded)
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
/** DELIVERY_OFFER_HOURS of the outlet's own opening time from now. */
async function offerDeadline(db: Tx | typeof prisma, outletId: string | null) {
  const o = outletId
    ? await db.outlet.findUnique({ where: { id: outletId }, select: { openHour: true, closeHour: true } })
    : null;
  return addBusinessHours(
    new Date(),
    DELIVERY_OFFER_HOURS,
    o?.openHour ?? BUSINESS_HOURS_IST.open,
    o?.closeHour ?? BUSINESS_HOURS_IST.close
  );
}

/** A pickup is packed, then handed over the counter against the code (handOverPickup). */
const NEXT_PICKUP: Record<string, string[]> = { [S.ACCEPTED]: [S.PREPARING, S.READY], [S.PREPARING]: [S.READY] };

/**
 * The way forward from each status an outlet works through. A rider's
 * delivery is closed by completeDelivery, never from here: the outlet can't
 * mark its own riders' drops delivered.
 */
const NEXT: Record<string, string[]> = {
  [S.ACCEPTED]: [S.PREPARING],
  [S.PREPARING]: [S.READY],
  [S.READY]: [S.OUT_FOR_DELIVERY, S.SHIPPED],
  [S.SHIPPED]: [S.DELIVERED],
  [S.DELIVERY_FAILED]: [S.READY],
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
    // The commission frozen at order time: a commission line skips the
    // supply-price margin check on a re-route exactly as it did then.
    product: { ...i.variant.product, commissionPercent: termsFromJson(i.commissionTerms)?.percent ?? null },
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

/** In-app (and push); with `sms`, a text too — the order number is always var1. */
async function notifyCustomer(orderId: string, title: string, message: string, sms?: { event: OrderUpdateEvent; vars: string[] }) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { userId: true, orderNumber: true, address: { select: { phone: true } }, user: { select: { phone: true } } },
  });
  if (!order) return;
  await createNotification({
    userId: order.userId,
    type: "ORDER_UPDATE",
    title,
    message,
    link: `/account/orders/${orderId}`,
  });
  if (sms) await sendOrderUpdate(order.address?.phone ?? order.user.phone, sms.event, [order.orderNumber, ...sms.vars]);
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
  await logStock(
    tx,
    movements.map((m) => ({
      outletId: m.outletId,
      variantId: m.variantId,
      change: -m.quantity,
      kind: STOCK_MOVE_KINDS.ONLINE_ORDER,
      orderId: input.orderId,
      deliveryId: input.deliveryId,
    }))
  );
}

/**
 * Fix the supply price a partner is paid for a delivery's platform lines
 * when it is offered, from the APPROVED listing — so a price edited later
 * never changes what an order already on its way pays out (plan §8.2).
 *
 * A partner's supply-price line with no approved price (its edit is back in
 * review) throws rather than freeze null, which would pay the partner ₹0:
 * the caller re-routes it to another outlet.
 * ponytail: no fallback to the last approved price — listings keep no
 * history of it; add a column (Inventory.approvedSupplyPrice) if partners
 * re-pricing mid-order turns out to be common.
 */
async function freezeSupply(tx: Tx | typeof prisma, deliveryId: string, outletId: string) {
  const lines = await tx.orderItem.findMany({
    where: { deliveryId, cancelledAt: null, kind: PRODUCT_KINDS.PLATFORM },
    select: { id: true, variantId: true, name: true, commissionTerms: true },
  });
  if (lines.length === 0) return;
  const [listings, outlet] = await Promise.all([
    tx.inventory.findMany({
      where: { outletId, variantId: { in: lines.map((l) => l.variantId) }, listingStatus: "APPROVED" },
      select: { variantId: true, supplyPrice: true },
    }),
    tx.outlet.findUnique({ where: { id: outletId }, select: { type: true, name: true } }),
  ]);
  for (const l of lines) {
    const supplyPrice = listings.find((i) => i.variantId === l.variantId)?.supplyPrice ?? null;
    if (supplyPrice === null && outlet?.type === OUTLET_TYPES.PARTNER && !termsFromJson(l.commissionTerms)) {
      throw new Error(`${outlet.name} has no approved supply price for ${l.name}`);
    }
    await tx.orderItem.update({ where: { id: l.id }, data: { supplyPrice } });
  }
}

/** Give back what a delivery holds, by how far the order's stock got. */
async function releaseDeliveryStock(tx: Tx, deliveryId: string, inventoryStatus: string) {
  const moves = await tx.orderStockMovement.findMany({ where: { deliveryId } });
  if (inventoryStatus !== "RELEASED") {
    await logStock(
      tx,
      moves.map((m) => ({
        outletId: m.outletId,
        variantId: m.variantId,
        change: m.quantity,
        kind: STOCK_MOVE_KINDS.ORDER_RELEASED,
        orderId: m.orderId,
        deliveryId,
      }))
    );
  }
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
  // A failed attempt is about to be retried or taken back; moving the order
  // backwards meanwhile would only send the customer a confusing email.
  if (any(S.DELIVERY_FAILED)) return;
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
    select: { id: true, outletId: true, mode: true, order: { select: { orderNumber: true, total: true } } },
  });
  let sendCode = false;
  let offered = false;
  for (const d of waiting) {
    if (d.mode === "PICKUP") {
      offered = (await startPickup(d.id, d.outletId!, orderId, d.order.orderNumber)) || offered;
      continue;
    }
    const won = await prisma.delivery.updateMany({
      where: { id: d.id, status: S.AWAITING_PAYMENT },
      data: { status: S.OFFERED, offerExpiresAt: await offerDeadline(prisma, d.outletId) },
    });
    if (won.count === 0) continue;
    offered = true;
    // Only this call won the confirmation, so the code goes out once. A
    // courier box has no rider at the door to read it to.
    if (d.mode === "LOCAL") sendCode = true;
    if (!d.outletId) continue;
    // Routed at checkout; the outlet may since have paused or been
    // suspended, or its supply price gone back to review. Then it goes
    // straight on to the next outlet instead.
    const open = (await prisma.outlet.count({ where: { id: d.outletId, ...takingOrders() } })) > 0;
    const problem = !open
      ? "Not taking orders"
      : await freezeSupply(prisma, d.id, d.outletId).then(
          () => null,
          (e) => (e instanceof Error ? e.message : "Couldn't price it")
        );
    if (problem) {
      await rejectDelivery(d.id, problem, null);
      continue;
    }
    await announceOffer(d.outletId, d.order.orderNumber, d.id);
  }
  if (sendCode) await sendDeliveryCode(orderId);
  // Every payment path calls this; only the one that offered something tells
  // staff, so a paid order is announced once.
  // ponytail: two confirmations racing over a multi-delivery order can each
  // win a delivery and both announce; a "confirmedAt" claim on Order fixes it.
  if (offered) {
    const { orderNumber, total } = waiting[0].order;
    await notifyStaff("order:read", {
      type: "NEW_ORDER",
      title: `New order ${orderNumber} · ${formatINR(toPaise(Number(total)))}`,
      message: `Paid and offered to ${waiting.length === 1 ? "its nursery" : `${waiting.length} nurseries`}.`,
      link: `/admin/orders/${orderId}`,
      actions: [{ label: "View order", href: `/admin/orders/${orderId}` }],
    });
  }
}

/**
 * A pickup is paid for: the customer picked it off this shop's shelf, so
 * there's nobody else to offer it to and nothing to accept. If its partner
 * price can't be settled it's refunded instead.
 */
async function startPickup(deliveryId: string, outletId: string, orderId: string, orderNumber: string): Promise<boolean> {
  const won = await prisma.delivery.updateMany({
    where: { id: deliveryId, status: S.AWAITING_PAYMENT },
    data: { status: S.ACCEPTED, acceptedAt: new Date() },
  });
  if (won.count === 0) return false;
  try {
    await freezeSupply(prisma, deliveryId, outletId);
  } catch (error) {
    await rejectDelivery(deliveryId, error instanceof Error ? error.message : "Couldn't price it", null, [S.ACCEPTED]);
    return true;
  }
  const outlet = await prisma.outlet.findUniqueOrThrow({ where: { id: outletId }, select: { slug: true, name: true } });
  await notifyOutletTeam(outletId, "outlet_order:read", {
    type: "NEW_ORDER",
    title: `Pickup order ${orderNumber}, paid`,
    message: "The customer bought it in your shop. Hand it over when they show their 4-digit code.",
    link: `/outlet/${outlet.slug}/orders/${deliveryId}`,
    actions: [{ label: "Open it", href: `/outlet/${outlet.slug}/orders/${deliveryId}` }],
  });
  await notifyCustomer(orderId, `Paid. Collect it at ${outlet.name}`, "Show the 4-digit code on your order page at the counter.");
  return true;
}

/**
 * Handed over the counter against the customer's code. Five wrong codes make
 * a new one, so nobody can keep guessing one and the customer isn't stuck.
 */
export async function handOverPickup(deliveryId: string, outletId: string, code: string) {
  const d = await prisma.delivery.findFirst({
    where: { id: deliveryId, outletId, mode: "PICKUP", status: { in: [S.ACCEPTED, S.PREPARING, S.READY] } },
    select: { orderId: true, order: { select: { deliveryOtp: true } } },
  });
  if (!d) throw new UserError("This order isn't waiting to be collected");
  // Five wrong ones only make a new code, so without this a shop could guess for as long as it liked.
  if (!rateLimit(`pickup:${deliveryId}`, 10, 24 * 3_600_000)) {
    throw new UserError("Too many codes tried for this order today. Call Peace Nursery and we'll sort it out.");
  }
  // Spend the try before comparing, so parallel guesses can't get past the limit.
  const tried = await prisma.delivery.updateMany({
    where: { id: deliveryId, otpTries: { lt: DELIVERY_OTP_MAX_TRIES } },
    data: { otpTries: { increment: 1 } },
  });
  if (tried.count === 0) {
    await prisma.$transaction([
      prisma.order.update({ where: { id: d.orderId }, data: { deliveryOtp: String(randomInt(0, 10_000)).padStart(4, "0") } }),
      prisma.delivery.update({ where: { id: deliveryId }, data: { otpTries: 0 } }),
    ]);
    invalidateOrders(d.orderId);
    throw new UserError("Too many wrong codes, so the customer has a new one. Ask them to reload their order page.");
  }
  if (!d.order.deliveryOtp || !otpMatches(code, d.order.deliveryOtp)) throw new UserError("That code isn't right. Check it on the customer's order page.");
  const won = await prisma.delivery.updateMany({
    where: { id: deliveryId, status: { in: [S.ACCEPTED, S.PREPARING, S.READY] } },
    data: { status: S.DELIVERED, deliveredAt: new Date() },
  });
  if (won.count === 0) throw new UserError("Someone else just updated this order");
  await afterChange(deliveryId);
  // Not settle(): its WhatsApp says "delivered", and they're at the counter.
  await settleDelivery(deliveryId).catch((error) => console.error("[deliveries] settlement failed", deliveryId, error));
}

/**
 * Tell the outlet's team about a new offer — or, when the outlet has
 * auto-accept on, accept it straight away (the same accept as the button:
 * its stock was reserved when the order was routed here) and tell them it's
 * theirs to pack.
 */
async function announceOffer(outletId: string, orderNumber: string, deliveryId: string) {
  const outlet = await prisma.outlet.findUnique({ where: { id: outletId }, select: { slug: true, autoAccept: true } });
  if (!outlet) return;
  const link = `/outlet/${outlet.slug}/orders`;
  if (outlet.autoAccept) {
    const accepted = await acceptDelivery(deliveryId, outletId).then(
      () => true,
      (error) => (console.warn("[deliveries] auto-accept failed", deliveryId, error), false)
    );
    if (accepted) {
      await notifyOutletTeam(outletId, "outlet_order:read", {
        type: "NEW_ORDER",
        title: `New order ${orderNumber}, accepted`,
        message: "Auto-accept took it for you. Pack it and choose who delivers it.",
        link: `${link}?view=pack`,
        actions: [{ label: "Pack it", href: `${link}?view=pack` }],
      });
      return;
    }
  }
  await notifyOutletTeam(outletId, "outlet_order:read", {
    type: "NEW_ORDER",
    title: `New order ${orderNumber}`,
    message: `Accept it within ${DELIVERY_OFFER_HOURS} opening hours or it goes to another nursery.`,
    link,
    actions: [{ label: "Review offer", href: link }],
  });
}

/**
 * The outlet says yes. Only while the offer stands, and not while suspended.
 * A paused outlet gets no new offers but may still take what it was offered.
 */
export async function acceptDelivery(deliveryId: string, outletId: string) {
  const won = await prisma.delivery.updateMany({
    where: {
      id: deliveryId,
      outletId,
      status: S.OFFERED,
      offerExpiresAt: { gt: new Date() },
      outlet: { status: OUTLET_STATUSES.ACTIVE },
    },
    data: { status: S.ACCEPTED, acceptedAt: new Date() },
  });
  if (won.count === 0) throw new UserError("This order is no longer waiting for you");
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
    select: { status: true, mode: true, riderId: true },
  });
  if (!delivery) throw new UserError("Order not found");
  if (!(delivery.mode === "PICKUP" ? NEXT_PICKUP : NEXT)[delivery.status]?.includes(to)) throw new UserError("That step isn't next for this order");
  if (to === S.SHIPPED && delivery.mode !== "COURIER") throw new UserError("Only courier orders are shipped");
  if (to === S.OUT_FOR_DELIVERY && delivery.mode === "COURIER") throw new UserError("Courier orders are shipped, with a tracking number");
  if (to === S.SHIPPED && !tracking?.trackingNumber) throw new UserError("Add the courier's AWB number");
  if (to === S.OUT_FOR_DELIVERY) return dispatch(deliveryId, { outletId });
  // Cash on delivery is only ever collected by a rider (completeDelivery).
  if (to === S.DELIVERED && (await codDuePaise(deliveryId)) > 0) {
    throw new UserError("Cash on delivery is still due; only a delivery person can collect it");
  }

  const won = await prisma.delivery.updateMany({
    where: { id: deliveryId, outletId, status: delivery.status },
    data: {
      status: to,
      ...(to === S.DELIVERED ? { deliveredAt: new Date() } : {}),
      ...(to === S.SHIPPED
        ? { trackingNumber: tracking!.trackingNumber, courierName: tracking!.courierName, attempts: { increment: 1 } }
        : {}),
      ...(to === S.READY ? { failReason: null } : {}),
    },
  });
  if (won.count === 0) throw new UserError("Someone else just updated this order");
  if (to === S.SHIPPED) {
    const d = await prisma.delivery.findUniqueOrThrow({ where: { id: deliveryId }, select: { orderId: true } });
    await notifyCustomer(
      d.orderId,
      "Your plants are with the courier",
      `AWB ${tracking!.trackingNumber}${tracking!.courierName ? ` (${tracking!.courierName})` : ""}. Track it on your order page.`
    );
  }
  if (to === S.READY && delivery.mode === "PICKUP") {
    const d = await prisma.delivery.findUniqueOrThrow({ where: { id: deliveryId }, select: { orderId: true, outlet: { select: { name: true } } } });
    await notifyCustomer(d.orderId, `Ready to collect at ${d.outlet?.name ?? "the shop"}`, "Show the 4-digit code on your order page at the counter.");
  }
  await afterChange(deliveryId);
  if (to === S.DELIVERED) await settle(deliveryId);
}

/**
 * After a handover: text the customer, and book a partner's earning. Never
 * fails the handover: the daily run pays out what this missed.
 */
async function settle(deliveryId: string) {
  const d = await prisma.delivery.findUnique({
    where: { id: deliveryId },
    select: { order: { select: { orderNumber: true, address: { select: { phone: true } }, user: { select: { phone: true } } } } },
  });
  if (d) await sendOrderUpdate(d.order.address?.phone ?? d.order.user.phone, "DELIVERED", [d.order.orderNumber]);
  await settleDelivery(deliveryId).catch((error) => console.error("[deliveries] settlement failed", deliveryId, error));
}

/**
 * The order's handover code on WhatsApp (template WHATSAPP_DELIVERY_TEMPLATE),
 * so the customer has it without opening the order page. Never throws: the
 * code is on the order page either way. Logged like an SMS; returns how it went.
 */
async function sendDeliveryCode(orderId: string): Promise<"SENT" | "FAILED" | "DRY_RUN" | "NO_PHONE"> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { deliveryOtp: true, address: { select: { phone: true } }, user: { select: { phone: true } } },
  });
  const otp = order?.deliveryOtp;
  const digits = (order?.address?.phone ?? order?.user.phone ?? "").replace(/\D/g, "").slice(-10);
  if (!otp || digits.length !== 10) return "NO_PHONE";
  const log = (status: string, error?: string) =>
    prisma.messageLog
      .create({ data: { channel: "WHATSAPP", to: `…${digits.slice(-4)}`, template: "DELIVERY_CODE", status, error } })
      .catch((e) => console.warn("[whatsapp] could not log", e));
  const template = process.env.WHATSAPP_DELIVERY_TEMPLATE;
  if (!template || !process.env.WHATSAPP_TOKEN || !process.env.WHATSAPP_PHONE_NUMBER_ID) {
    await log("DRY_RUN");
    return "DRY_RUN";
  }
  try {
    await sendWhatsAppOtp(`91${digits}`, otp, template, null);
    await log("SENT");
    return "SENT";
  } catch (error) {
    await log("FAILED", error instanceof Error ? error.message.slice(0, 200) : "send failed");
    return "FAILED";
  }
}

/** The rider at the door asks for the code to be sent to the customer again. */
export async function resendDeliveryCode(deliveryId: string, riderId: string) {
  const d = await prisma.delivery.findFirst({
    where: { id: deliveryId, riderId, status: S.OUT_FOR_DELIVERY },
    select: { orderId: true },
  });
  if (!d) throw new UserError("This delivery isn't out with you");
  const result = await sendDeliveryCode(d.orderId);
  if (result === "NO_PHONE") throw new UserError("No phone number on this order");
  if (result === "FAILED") throw new UserError("WhatsApp didn't send. Ask them to open their order page.");
  return result;
}

/**
 * A rider's delivery leaves the outlet with the order's code (sent on
 * WhatsApp when the order was confirmed, and on the order page), and the
 * customer is told it's on the way.
 */
async function dispatch(deliveryId: string, scope: { outletId: string } | { riderId: string }) {
  const order = await prisma.order.findFirst({ where: { deliveries: { some: { id: deliveryId } } }, select: { deliveryOtp: true } });
  // Orders from before the code was made at checkout get one now.
  const otp = order?.deliveryOtp ?? String(randomInt(0, 10_000)).padStart(4, "0");
  const won = await prisma.delivery.updateMany({
    where: { id: deliveryId, ...scope, status: S.READY, mode: "LOCAL", riderId: { not: null } },
    data: {
      status: S.OUT_FOR_DELIVERY,
      otp,
      otpTries: 0,
      failReason: null,
      attempts: { increment: 1 },
    },
  });
  if (won.count === 0) {
    const d = await prisma.delivery.findFirst({ where: { id: deliveryId, ...scope }, select: { riderId: true } });
    throw new UserError(d && !d.riderId ? "Choose the delivery person taking it first" : "Someone else just updated this order");
  }
  const d = await prisma.delivery.findUniqueOrThrow({
    where: { id: deliveryId },
    select: {
      orderId: true,
      rider: { select: { name: true } },
    },
  });
  await notifyCustomer(
    d.orderId,
    "Out for delivery today",
    `${d.rider?.name ?? "Our delivery person"} is bringing your plants. Keep the delivery OTP ready: it's on WhatsApp and on your order page.`,
    { event: "DISPATCHED", vars: [d.rider?.name ?? "Our delivery person"] }
  );
  // An old order's code was made just now: the customer needs it too.
  if (!order?.deliveryOtp) {
    await prisma.order.update({ where: { id: d.orderId }, data: { deliveryOtp: otp } });
    await sendDeliveryCode(d.orderId);
  }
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

    // A pickup never moves: the customer chose this shop, at its own price.
    const stays = (i: (typeof delivery.items)[number]) => i.kind === PRODUCT_KINDS.OUTLET || delivery.mode === "PICKUP";
    const dropped = delivery.items.filter(stays);
    const moving = delivery.items.filter((i) => !stays(i));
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
        // Off to another outlet: the first shop's coupon on these lines is no
        // longer its to fund, so Peace Nursery takes it over (settlement counts
        // couponDiscount less the lines' outletDiscount as Peace Nursery's).
        data: { deliveryId: hold.id, outletId: null, outletDiscount: 0 },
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
      select: { total: true, deliveryFee: true, items: { select: { id: true, total: true, outletDiscount: true, shopCouponDiscount: true } } },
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
 * An outlet stopped taking orders (suspended, or paused by its owner): every
 * offer it hasn't answered goes on to the next outlet, as if it had said no.
 * Returns how many moved.
 */
export async function rerouteOutletOffers(outletId: string, reason: string): Promise<number> {
  const offered = await prisma.delivery.findMany({
    where: { outletId, status: S.OFFERED },
    select: { id: true },
  });
  let moved = 0;
  for (const d of offered) {
    if (await rejectDelivery(d.id, reason, null)) moved++;
  }
  return moved;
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
  if (!coverage) return holdNeedsOperator(hold.orderId);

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
    await holdNeedsOperator(hold.orderId);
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

/** No nursery took a hold's lines: the delivery desk has to place them. */
async function holdNeedsOperator(orderId: string) {
  const order = await prisma.order.findUnique({ where: { id: orderId }, select: { orderNumber: true } });
  await notifyStaff("order:reassign", {
    type: "DELIVERY",
    title: `Order ${order?.orderNumber ?? orderId} needs an outlet`,
    message: `No nursery could take it. Assign one within ${DELIVERY_HOLD_HOURS} hours or it's cancelled and refunded.`,
    link: "/admin/deliveries",
    actions: [{ label: "Reassign", href: "/admin/deliveries" }],
  });
}

/**
 * A complaint upheld as a replacement (plan §10): the same items again, free,
 * as a new delivery routed the normal way — the original outlet first only
 * if the router picks it. Copies of the lines at zero price wait on hold
 * while the router finds them an outlet; if none can, they stay on hold for
 * an operator like any other. Returns the new delivery's id.
 *
 * ponytail: a replacement nobody can send expires off hold like a normal
 * one, "refunding" ₹0; the operator then refunds the complaint instead.
 */
export async function replaceLines(orderId: string, itemIds: string[]) {
  const originals = await prisma.orderItem.findMany({
    where: { id: { in: itemIds }, orderId, cancelledAt: null },
  });
  if (originals.length === 0) throw new UserError("Nothing to replace");
  // Bought in the shop: there's no address to send a new one to.
  if ((await prisma.delivery.count({ where: { orderId, mode: "PICKUP" } })) > 0) {
    throw new UserError("This was bought in the shop. Refund it, or swap it at the counter.");
  }
  const hold = await prisma.delivery.create({
    data: {
      orderId,
      mode: "LOCAL",
      status: S.ON_HOLD,
      fee: 0,
      etaDaysMin: 0,
      etaDaysMax: 0,
      holdExpiresAt: hoursFromNow(DELIVERY_HOLD_HOURS),
      items: {
        create: originals.map((i) => ({
          orderId,
          variantId: i.variantId,
          name: i.name,
          sku: i.sku,
          kind: i.kind,
          quantity: i.quantity,
          price: 0,
          effectivePrice: 0,
          total: 0,
          replacesItemId: i.id,
        })),
      },
    },
  });
  await rerouteHeld(hold.id, [], Number.MAX_SAFE_INTEGER);
  await afterChange(hold.id);
  return hold.id;
}

type HeldLine = { id: string; variantId: string; quantity: number; name: string };

/**
 * Hand some (or all) of an ON_HOLD delivery's lines to one outlet: take its
 * stock, and offer it. All lines → the hold delivery itself becomes the
 * offer (keeping its fee); some → they move to a new delivery.
 *
 * Race-safe: the hold is claimed with a conditional update first (a second
 * offer of the same hold waits on that row, then finds it moved on), and only
 * lines still on the hold move — otherwise it throws and nothing changes.
 */
async function offerHeldLinesTx(tx: Tx, holdId: string, outlet: OutletRef, mode: "LOCAL" | "COURIER", lines: HeldLine[]) {
  const claimed = await tx.delivery.updateMany({
    where: { id: holdId, status: S.ON_HOLD },
    data: { updatedAt: new Date() },
  });
  if (claimed.count !== 1) throw new UserError("No longer on hold");
  const hold = await tx.delivery.findUniqueOrThrow({
    where: { id: holdId },
    include: {
      items: { where: { cancelledAt: null }, select: { id: true } },
      order: { select: { id: true, orderNumber: true, inventoryStatus: true } },
    },
  });
  // Cash still due at the door: only an outlet whose riders take COD.
  const codPending = await tx.payment.count({ where: { orderId: hold.orderId, method: "COD", status: "PENDING" } });
  if (codPending > 0 && (mode !== "LOCAL" || !outlet.codEnabled)) {
    throw new UserError(`${outlet.name} can't collect cash on delivery`);
  }
  // …and it takes cash for each of these products (its own per-product choice).
  if (codPending > 0) {
    const refused = await tx.inventory.findFirst({
      where: { outletId: outlet.id, variantId: { in: lines.map((l) => l.variantId) }, codEnabled: false },
      select: { variant: { select: { product: { select: { name: true } } } } },
    });
    if (refused) throw new UserError(`${outlet.name} doesn't take cash on delivery for ${refused.variant.product.name}`);
  }

  const ids = lines.map((l) => l.id);
  const all = hold.items.every((i) => ids.includes(i.id));
  const offer = {
    outletId: outlet.id,
    mode,
    status: S.OFFERED,
    etaDaysMin: outlet.etaDaysMin,
    etaDaysMax: outlet.etaDaysMax,
    offerExpiresAt: await offerDeadline(tx, outlet.id),
    holdExpiresAt: null,
  };
  const target = all
    ? await tx.delivery.update({ where: { id: holdId }, data: offer })
    : await tx.delivery.create({ data: { ...offer, orderId: hold.orderId, fee: 0 } });

  const moved = await tx.orderItem.updateMany({
    where: { id: { in: ids }, deliveryId: holdId, cancelledAt: null },
    data: { deliveryId: target.id, outletId: outlet.id },
  });
  if (moved.count !== lines.length) throw new UserError("Some of these items were just moved by someone else");
  await reserveForDelivery(tx, {
    orderId: hold.orderId,
    deliveryId: target.id,
    outletId: outlet.id,
    captured: hold.order.inventoryStatus === "CAPTURED",
    lines: lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity, productName: l.name })),
  });
  await freezeSupply(tx, target.id, outlet.id);
  return { orderNumber: hold.order.orderNumber, targetId: target.id };
}

async function offerHeldLines(holdId: string, outlet: OutletRef, mode: "LOCAL" | "COURIER", lines: HeldLine[]) {
  const offered = await prisma.$transaction((tx) => offerHeldLinesTx(tx, holdId, outlet, mode, lines));
  await announceOffer(outlet.id, offered.orderNumber, offered.targetId);
}

/**
 * An operator gives an ON_HOLD delivery to an outlet they chose, or moves a
 * live one (not yet on the road, or back after a failed attempt) to another
 * outlet. The outlet must reach the customer's address. Outlet-product lines
 * can't move: only their own outlet sells them.
 *
 * One transaction: when the chosen outlet can't take it (stock, cash on
 * delivery, supply price) it throws and the delivery stays exactly as it was.
 */
export async function assignDelivery(deliveryId: string, outletId: string, actorId: string) {
  const delivery = await prisma.delivery.findUnique({
    where: { id: deliveryId },
    include: {
      items: { where: { cancelledAt: null }, include: LINE_INCLUDE },
      order: { select: { orderNumber: true } },
      outlet: { select: { slug: true } },
    },
  });
  if (!delivery) throw new UserError("Delivery not found");
  if (delivery.outletId === outletId) throw new UserError("It is already with that outlet");
  if (delivery.mode === "PICKUP") throw new UserError("The customer bought this in the shop, so it can't move to another one");
  if (delivery.items.some((i) => i.kind === PRODUCT_KINDS.OUTLET)) {
    throw new UserError("Outlet products can only come from their own outlet");
  }

  const coverage = await coverageFor(delivery.orderId);
  const outlet = coverage
    ? (coverage.local.find((o) => o.id === outletId) ?? coverage.courier.find((o) => o.id === outletId))
    : undefined;
  if (!outlet) throw new UserError(`That outlet doesn't deliver to ${coverage?.pincode ?? "this address"}`);
  const mode = coverage!.local.some((o) => o.id === outletId) ? "LOCAL" : "COURIER";

  const live = delivery.status !== S.ON_HOLD;
  const offered = await prisma.$transaction(
    async (tx) => {
      // Close it the way a rejection would, so the stock goes back and the
      // lines land on hold; then give them to the chosen outlet.
      const holdId = live ? await closeForOverride(tx, deliveryId, actorId) : deliveryId;
      if (!holdId) throw new UserError("This delivery can't be moved any more");
      const lines = await tx.orderItem.findMany({
        where: { deliveryId: holdId, cancelledAt: null },
        select: { id: true, variantId: true, quantity: true, name: true },
      });
      return offerHeldLinesTx(tx, holdId, outlet, mode, lines);
    },
    { timeout: 20_000 }
  );

  if (live) {
    // A doorstep QR or link from a failed attempt must not stay payable.
    if (delivery.codQrId) await closeQr(delivery.codQrId);
    if (delivery.codLinkId) await closeLink(delivery.codLinkId);
    if (delivery.outletId) {
      const link = delivery.outlet ? `/outlet/${delivery.outlet.slug}/orders` : "/outlet";
      await notifyOutletTeam(delivery.outletId, "outlet_order:read", {
        type: "DELIVERY",
        title: `Order ${delivery.order.orderNumber} moved to another nursery`,
        message: "Peace Nursery moved it. Don't send it; the stock it held is back in your count.",
        link,
        actions: [{ label: "Open orders", href: link }],
      });
    }
    if (delivery.riderId) {
      await createNotification({
        userId: delivery.riderId,
        type: "DELIVERY",
        title: `Order ${delivery.order.orderNumber} is no longer yours`,
        message: "It moved to another nursery. Don't take it out.",
        link: "/rider/deliveries",
      });
    }
  }
  const names = delivery.items.map((i) => i.variant.product.name).join(", ");
  await notifyCustomer(
    delivery.orderId,
    `${outlet.name} is sending ${names}`,
    `It now ${formatArrival(outlet.etaDaysMin, outlet.etaDaysMax).replace(/^Arrives/, "arrives")}. The price you paid stays the same.`
  );
  await announceOffer(outlet.id, offered.orderNumber, offered.targetId);
  await afterChange(offered.targetId);
}

/**
 * Close a live delivery for an operator override, moving its lines to a new
 * hold, inside the caller's transaction. A failed one is back at its outlet
 * (or with its rider) and gives its stock back the same way.
 */
async function closeForOverride(tx: Tx, deliveryId: string, actorId: string): Promise<string | null> {
  const won = await tx.delivery.updateMany({
    where: { id: deliveryId, status: { in: [S.OFFERED, S.ACCEPTED, S.PREPARING, S.READY, S.DELIVERY_FAILED] } },
    data: { status: S.REJECTED, closeReason: "Moved by Peace Nursery", closedBy: actorId, otp: null },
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
    // Off to another outlet: the first shop's coupon on these lines is no
    // longer its to fund, so Peace Nursery takes it over (settlement counts
    // couponDiscount less the lines' outletDiscount as Peace Nursery's).
    data: { deliveryId: hold.id, outletId: null, outletDiscount: 0 },
  });
  return hold.id;
}

/**
 * Cancel a delivery that hasn't left (or came back after a failed attempt):
 * give its stock back, drop its lines and — for a paid order — refund them
 * and its fee.
 */
export async function cancelDelivery(
  deliveryId: string,
  reason: string,
  actorId: string | null,
  refund = true,
  from: string[] = [S.AWAITING_PAYMENT, S.OFFERED, S.ACCEPTED, S.PREPARING, S.READY, S.ON_HOLD, S.DELIVERY_FAILED]
) {
  const closed = await prisma.$transaction(async (tx) => {
    const won = await tx.delivery.updateMany({
      where: { id: deliveryId, status: { in: from } },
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
      select: { total: true, deliveryFee: true, items: { select: { id: true, total: true, outletDiscount: true, shopCouponDiscount: true } } },
    });
    const amountPaise =
      linesValuePaise(order, order.items, closed.items.map((i) => i.id)) + toPaise(Number(closed.fee));
    await issueRefund({ orderId: closed.orderId, deliveryId, amountPaise, reason });
    await notifyCustomer(
      closed.orderId,
      `${closed.items.map((i) => i.variant.product.name).join(", ")} cancelled`,
      `${reason}. ₹${(amountPaise / 100).toLocaleString("en-IN")} is on its way back to you.`,
      { event: "CANCELLED", vars: [(amountPaise / 100).toLocaleString("en-IN")] }
    );
  }
  await afterChange(deliveryId);
  return true;
}

/**
 * Cancel every delivery of an order that hasn't left. The order itself is
 * moved by the caller; refunds follow only when the order was paid.
 */
export async function cancelOrderDeliveries(
  orderId: string,
  reason: string,
  actorId: string | null = null,
  from?: string[]
) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { deliveries: { select: { id: true } }, payments: { select: { status: true, method: true } } },
  });
  if (!order) return;
  const paid = order.payments.some((p) => p.status === "CAPTURED" || p.method === "COD");
  for (const d of order.deliveries) await cancelDelivery(d.id, reason, actorId, paid, from);
}

/**
 * The clock: offers nobody answered are rejected (and re-routed); holds
 * nobody resolved are cancelled and refunded; failed deliveries nobody sent
 * again or took back within FAILED_DELIVERY_MAX_HOURS are taken back
 * (stock back, refund). Run by cron and, best-effort, whenever an outlet or
 * an operator opens their orders.
 */
export async function expireDeliveryDeadlines(limit = 25) {
  const now = new Date();
  // ponytail: no failedAt column, so the clock is updatedAt — any later edit
  // (a rider chosen for the retry) restarts it. Add Delivery.failedAt if that
  // lets failed deliveries linger.
  const failedBefore = new Date(now.getTime() - FAILED_DELIVERY_MAX_HOURS * 60 * 60 * 1000);
  const [lapsed, stale, failed] = await Promise.all([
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
    prisma.delivery.findMany({
      where: { status: S.DELIVERY_FAILED, outletId: { not: null }, updatedAt: { lt: failedBefore } },
      select: { id: true, outletId: true, orderId: true, order: { select: { orderNumber: true } } },
      take: limit,
    }),
  ]);
  for (const d of lapsed) await rejectDelivery(d.id, "No answer in time", null);
  for (const d of stale) await cancelDelivery(d.id, "No nursery could send it in time", null);
  let returned = 0;
  for (const d of failed) {
    const done = await returnFailedDelivery(d.id, d.outletId!, null).then(
      () => true,
      (error) => (console.warn("[deliveries] failed-delivery return failed", d.id, error), false)
    );
    if (!done) continue;
    returned++;
    await notifyStaff("order:reassign", {
      type: "DELIVERY",
      title: `Failed delivery taken back: ${d.order.orderNumber}`,
      message: `Not sent again within ${FAILED_DELIVERY_MAX_HOURS} hours, so it was cancelled and refunded.`,
      link: `/admin/orders/${d.orderId}`,
      actions: [{ label: "View order", href: `/admin/orders/${d.orderId}` }],
    });
  }
  return { lapsed: lapsed.length, cancelled: stale.length, returned };
}

// ── Riders (plan §9.4) ─────────────────────────────────────────────────

/** Before it leaves, the outlet picks who takes it (or changes its mind). */
export async function assignRider(deliveryId: string, outletId: string, riderId: string) {
  if (!(await isRiderAt(riderId, outletId))) throw new UserError("That person doesn't deliver for this outlet");
  const won = await prisma.delivery.updateMany({
    where: {
      id: deliveryId,
      outletId,
      mode: "LOCAL",
      status: { in: [S.ACCEPTED, S.PREPARING, S.READY, S.DELIVERY_FAILED] },
    },
    data: { riderId },
  });
  if (won.count === 0) throw new UserError("A delivery person can't be chosen for this order now");
}

/** The rider picked it up and is on the way. */
export async function startDelivery(deliveryId: string, riderId: string) {
  await dispatch(deliveryId, { riderId });
}

/**
 * Cash still to collect at this door, in paise. A delivery collects its own
 * lines and fee; the order's last open delivery collects whatever is left,
 * so rounding never leaves a paisa owed. Refunds of dropped lines have
 * already come off the COD amount (lib/refunds.ts).
 */
export async function codDuePaise(deliveryId: string): Promise<number> {
  const delivery = await prisma.delivery.findUnique({
    where: { id: deliveryId },
    select: {
      id: true,
      fee: true,
      items: { where: { cancelledAt: null }, select: { id: true } },
      order: {
        select: {
          total: true,
          deliveryFee: true,
          items: { select: { id: true, total: true, outletDiscount: true, shopCouponDiscount: true } },
          payments: { where: { method: "COD", status: "PENDING" }, select: { amount: true } },
          deliveries: {
            select: { id: true, status: true, cashCollection: { select: { amount: true } } },
          },
        },
      },
    },
  });
  const cod = delivery?.order.payments[0];
  if (!delivery || !cod) return 0;

  const collected = delivery.order.deliveries.reduce(
    (sum, d) => sum + toPaise(Number(d.cashCollection?.amount ?? 0)),
    0
  );
  const left = Math.max(0, toPaise(Number(cod.amount)) - collected);
  const closed: string[] = [S.DELIVERED, S.CANCELLED, S.REJECTED];
  const othersOpen = delivery.order.deliveries.some((d) => d.id !== delivery.id && !closed.includes(d.status));
  if (!othersOpen) return left;
  const own =
    linesValuePaise(delivery.order, delivery.order.items, delivery.items.map((i) => i.id)) +
    toPaise(Number(delivery.fee));
  return Math.min(own, left);
}

/**
 * COD paid online at the door, by the UPI QR or the payment link: whether
 * Cashfree has the money for at least `due` paise, and the Cashfree order it
 * landed in (what a refund goes against). Asked of Cashfree every time —
 * never taken from the rider's phone.
 */
async function codPaidOnline(
  delivery: { codQrId: string | null; codLinkId: string | null },
  due: number
): Promise<{ paid: boolean; gatewayOrderId?: string }> {
  if (delivery.codQrId) {
    const qr = await cashfreeOrderPaid(delivery.codQrId, due);
    if (qr.paid) return { paid: true, gatewayOrderId: delivery.codQrId };
  }
  if (delivery.codLinkId) {
    const link = await getCashfreeLink(delivery.codLinkId);
    if (link.link_status === "PAID" && paiseOf(link.link_amount_paid) >= due) {
      return { paid: true, gatewayOrderId: await cashfreeLinkPaidOrder(delivery.codLinkId) };
    }
  }
  return { paid: false };
}

const COD_ONLINE_SELECT = {
  id: true,
  attempts: true,
  codLinkId: true,
  codLinkUrl: true,
  codQrId: true,
  codQrImage: true,
  order: {
    select: {
      orderNumber: true,
      userId: true,
      user: { select: { email: true } },
      address: { select: { name: true, phone: true } },
    },
  },
} as const;

/**
 * How long a doorstep QR stays payable. Cashfree won't expire an order
 * sooner than 15 minutes out; an unused QR is closed when it's replaced.
 */
const COD_QR_MINUTES = 30;

/** Closes a QR or link nobody paid, so the customer can't pay twice. Best effort. */
const closeQr = (id: string) => terminateCashfreeOrder(id).catch(() => null);
const closeLink = (id: string) => cancelCashfreeLink(id).catch(() => null);

/**
 * COD paid online: a UPI QR for exactly what's due, shown on the rider's
 * phone for the customer to scan with any UPI app. Behind it is a Cashfree
 * order of its own (codQrId); the same QR is reused while that order is open
 * and the amount stands.
 *
 * Only one online way to pay is open at a time, so a customer can't pay
 * twice: an unpaid payment link is cancelled first (and vice versa in
 * createCodPaymentLink). Both ids are kept, so a link paid in that same
 * instant is still found by codPaidOnline.
 */
export async function createCodQr(
  deliveryId: string,
  riderId: string
): Promise<{ image: string; amountPaise: number; paid: boolean }> {
  const delivery = await prisma.delivery.findFirst({
    where: { id: deliveryId, riderId, status: S.OUT_FOR_DELIVERY },
    select: COD_ONLINE_SELECT,
  });
  if (!delivery) throw new UserError("This delivery isn't with you any more");
  const due = await codDuePaise(deliveryId);
  if (due <= 0) throw new UserError("Nothing to collect on this one");

  if (delivery.codLinkId) await closeLink(delivery.codLinkId);
  if ((await codPaidOnline(delivery, due)).paid) {
    return { image: delivery.codQrImage ?? "", amountPaise: due, paid: true };
  }

  if (delivery.codQrId && delivery.codQrImage) {
    const existing = await getCashfreeOrder(delivery.codQrId).catch(() => null);
    if (existing?.order_status === "ACTIVE" && paiseOf(existing.order_amount) === due) {
      return { image: delivery.codQrImage, amountPaise: due, paid: false };
    }
    if (existing?.order_status === "ACTIVE") await closeQr(delivery.codQrId);
  }

  const order = await createCashfreeOrder({
    orderId: `cod_${deliveryId}_${Date.now()}`,
    amountPaise: due,
    customer: {
      id: delivery.order.userId,
      phone: delivery.order.address?.phone,
      name: delivery.order.address?.name,
      email: delivery.order.user.email,
    },
    note: `Cash on delivery, order ${delivery.order.orderNumber}`,
    expiresAt: new Date(Date.now() + COD_QR_MINUTES * 60_000),
  });
  const image = await cashfreeUpiQr(order.payment_session_id);
  await prisma.delivery.update({
    where: { id: deliveryId },
    data: { codQrId: order.order_id, codQrImage: image },
  });
  return { image, amountPaise: due, paid: false };
}

/** For the rider's screen while the customer pays: has the money arrived? */
export async function codOnlineStatus(deliveryId: string, riderId: string): Promise<{ paid: boolean }> {
  const delivery = await prisma.delivery.findFirst({
    where: { id: deliveryId, riderId, status: S.OUT_FOR_DELIVERY },
    select: { codQrId: true, codLinkId: true },
  });
  if (!delivery) throw new UserError("This delivery isn't with you any more");
  const due = await codDuePaise(deliveryId);
  if (due <= 0) return { paid: true };
  return { paid: (await codPaidOnline(delivery, due)).paid };
}

/**
 * COD by UPI: a Cashfree payment link for what's due, texted (and emailed)
 * to the customer and shown to the rider — for a customer who can't scan the
 * QR. The same link is reused while the amount stands; an open QR is closed
 * first (see createCodQr).
 */
export async function createCodPaymentLink(deliveryId: string, riderId: string) {
  const delivery = await prisma.delivery.findFirst({
    where: { id: deliveryId, riderId, status: S.OUT_FOR_DELIVERY },
    select: COD_ONLINE_SELECT,
  });
  if (!delivery) throw new UserError("This delivery isn't with you any more");
  const due = await codDuePaise(deliveryId);
  if (due <= 0) throw new UserError("Nothing to collect on this one");

  if (delivery.codQrId) {
    await closeQr(delivery.codQrId);
    if ((await codPaidOnline({ codQrId: delivery.codQrId, codLinkId: null }, due)).paid) {
      throw new UserError("Already paid by QR. Mark it delivered.");
    }
  }

  if (delivery.codLinkId && delivery.codLinkUrl) {
    const existing = await getCashfreeLink(delivery.codLinkId).catch(() => null);
    if (existing && paiseOf(existing.link_amount) === due && ["ACTIVE", "PAID"].includes(existing.link_status)) {
      return delivery.codLinkUrl;
    }
  }
  const link = await createCashfreeLink({
    // Unique per try: Cashfree never reuses a link_id.
    linkId: `cod_${deliveryId}_${delivery.attempts}_${Date.now()}`,
    amountPaise: due,
    purpose: `Peace Nursery order ${delivery.order.orderNumber}`,
    customer: {
      phone: delivery.order.address?.phone,
      name: delivery.order.address?.name,
      email: delivery.order.user.email,
    },
    notes: { deliveryId },
  });
  await prisma.delivery.update({
    where: { id: deliveryId },
    data: { codLinkId: link.link_id, codLinkUrl: link.link_url },
  });
  return link.link_url;
}

function otpMatches(given: string, expected: string) {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Handed over. Needs the customer's OTP — or, when that can't work, a
 * doorstep photo and why — and, on cash on delivery, the money: cash in the
 * rider's hand, or the UPI link paid.
 */
export async function completeDelivery(input: {
  deliveryId: string;
  riderId: string;
  otp?: string;
  proof?: { photo: string; note: string };
  cod?: "CASH" | "UPI";
}) {
  const delivery = await prisma.delivery.findFirst({
    where: { id: input.deliveryId, riderId: input.riderId, status: S.OUT_FOR_DELIVERY },
    select: { id: true, orderId: true, otp: true, otpTries: true, outletId: true, codLinkId: true, codQrId: true },
  });
  if (!delivery) throw new UserError("This delivery isn't with you any more");

  if (input.otp !== undefined) {
    // Spend the try before comparing, atomically, so parallel guesses can't
    // get past the limit.
    const tried = await prisma.delivery.updateMany({
      where: { id: delivery.id, otpTries: { lt: DELIVERY_OTP_MAX_TRIES } },
      data: { otpTries: { increment: 1 } },
    });
    if (tried.count === 0) throw new UserError("Too many wrong OTPs. Hand it over with a photo instead.");
    if (!delivery.otp || !otpMatches(input.otp, delivery.otp)) {
      const left = DELIVERY_OTP_MAX_TRIES - delivery.otpTries - 1;
      throw new UserError(left > 0 ? `That OTP isn't right. ${left} tries left.` : "That OTP isn't right. Use a photo instead.");
    }
  } else if (!input.proof?.photo.startsWith("proofs/") || input.proof.photo.includes("..") || !input.proof.note.trim()) {
    throw new UserError("Enter the customer's OTP, or add a photo and say why");
  }

  const due = await codDuePaise(delivery.id);
  if (due > 0 && !input.cod) throw new UserError(`Collect ₹${(due / 100).toLocaleString("en-IN")} first`);
  let upiOrderId: string | undefined;
  if (due > 0 && input.cod === "UPI") {
    // Paid by the doorstep QR or the texted link, as Cashfree reports it.
    const online = await codPaidOnline(delivery, due);
    if (!online.paid) throw new UserError("The online payment hasn't come through yet");
    upiOrderId = online.gatewayOrderId;
  }
  // A QR or link went out: if the customer paid it, recording cash as well
  // would count the money twice (and debit the outlet for cash it never got).
  if (
    due > 0 &&
    input.cod === "CASH" &&
    (delivery.codQrId || delivery.codLinkId) &&
    (await codPaidOnline(delivery, due)).paid
  ) {
    throw new UserError("The customer already paid online. Choose Online, not Cash.");
  }

  await prisma.$transaction(async (tx) => {
    const won = await tx.delivery.updateMany({
      where: { id: delivery.id, riderId: input.riderId, status: S.OUT_FOR_DELIVERY },
      data: {
        status: S.DELIVERED,
        deliveredAt: new Date(),
        otp: null,
        ...(input.otp === undefined && input.proof
          ? { proofPhoto: input.proof.photo, proofNote: input.proof.note }
          : {}),
      },
    });
    if (won.count === 0) throw new UserError("Someone else just updated this order");
    if (due > 0) {
      await tx.cashCollection.create({
        data: {
          deliveryId: delivery.id,
          outletId: delivery.outletId!,
          riderId: input.riderId,
          amount: due / 100,
          mode: input.cod!,
          // UPI went straight to Cashfree: nothing to hand in.
          ...(input.cod === "UPI"
            ? { depositedAt: new Date(), confirmedBy: "cashfree", gatewayOrderId: upiOrderId }
            : {}),
        },
      });
    }
  });
  if (input.otp === undefined) {
    // No OTP was used: the customer hears about it, so a drop that never
    // happened is reported rather than taken on the rider's word.
    await notifyCustomer(
      delivery.orderId,
      "Delivered without your OTP",
      `The delivery person left it with a photo: ${input.proof!.note}. Not with you? Tell us from this order.`
    );
  }
  await afterChange(delivery.id);
  await settle(delivery.id);
}

/**
 * Couldn't hand it over: the rider (or, for a courier, the outlet) says why.
 * The outlet then sends it again or takes it back.
 */
export async function failDelivery(
  deliveryId: string,
  scope: { riderId: string } | { outletId: string },
  reason: string
) {
  const won = await prisma.delivery.updateMany({
    where: { id: deliveryId, ...scope, status: { in: [S.OUT_FOR_DELIVERY, S.SHIPPED] } },
    data: { status: S.DELIVERY_FAILED, failReason: reason, otp: null },
  });
  if (won.count === 0) throw new UserError("This delivery isn't on the road any more");
  const d = await prisma.delivery.findUniqueOrThrow({
    where: { id: deliveryId },
    select: {
      orderId: true,
      outletId: true,
      order: { select: { orderNumber: true } },
      outlet: { select: { slug: true } },
    },
  });
  if (d.outletId && d.outlet) {
    const link = `/outlet/${d.outlet.slug}/orders`;
    await notifyOutletTeam(d.outletId, "outlet_order:read", {
      type: "DELIVERY",
      title: `Delivery failed: ${d.order.orderNumber}`,
      message: `${reason}. Send it again or take it back.`,
      link,
      actions: [{ label: "Open orders", href: link }],
    });
  }
  await notifyStaff("order:reassign", {
    type: "DELIVERY",
    title: `Delivery failed: ${d.order.orderNumber}`,
    message: `${reason}. The nursery will send it again or take it back.`,
    link: "/admin/deliveries",
    actions: [{ label: "Open deliveries", href: "/admin/deliveries" }],
  });
  await notifyCustomer(d.orderId, "We couldn't deliver your plants", `${reason}. The nursery will be in touch to try again.`, {
    event: "FAILED",
    vars: [reason],
  });
  await afterChange(deliveryId);
}

/** It came back to the outlet for good: stock back, customer refunded. */
export async function returnFailedDelivery(deliveryId: string, outletId: string, actorId: string | null) {
  const d = await prisma.delivery.findFirst({
    where: { id: deliveryId, outletId, status: S.DELIVERY_FAILED },
    select: { failReason: true },
  });
  if (!d) throw new UserError("Only a failed delivery can be taken back");
  const done = await cancelDelivery(
    deliveryId,
    `Returned to the nursery (${d.failReason ?? "delivery failed"})`,
    actorId,
    true,
    [S.DELIVERY_FAILED]
  );
  if (!done) throw new UserError("Someone else just updated this order");
}

/** The outlet counted a rider's cash in. Returns how many drops it covered. */
export async function confirmCashDeposit(outletId: string, riderId: string, actorId: string, counted?: number) {
  const open = await prisma.cashCollection.findMany({
    where: { outletId, riderId, mode: "CASH", depositedAt: null },
    select: { id: true, amount: true },
  });
  const total = open.reduce((n, c) => n + toPaise(Number(c.amount)), 0);
  // They may have collected more since the manager counted.
  if (counted !== undefined && toPaise(counted) !== total) throw new UserError(`It's ${formatINR(total)} now. Reload the page and count again.`);
  const { count } = await prisma.cashCollection.updateMany({
    where: { id: { in: open.map((c) => c.id) }, depositedAt: null },
    data: { depositedAt: new Date(), confirmedBy: actorId },
  });
  return count;
}

import "server-only";
import { logStock, STOCK_MOVE_KINDS } from "@/lib/stock-ledger";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { RESERVATION_TIMEOUT_MINUTES } from "@/lib/constants";
import { notifyOutletTeam, notifyStaff } from "@/lib/notify";
import { releaseOrderBenefits } from "@/lib/order-status";
import { closeUnpaidCheckout } from "@/lib/confirm-payment";
import { UserError } from "@/lib/user-error";

type TxClient = Prisma.TransactionClient;

export interface ReservationLineItem {
  variantId: string;
  quantity: number;
  productName: string;
  /**
   * Outlets that may fill this line, most preferred first (see
   * candidateSources in lib/delivery-availability.ts). Empty means nobody
   * reaches the customer with it.
   */
  sources: string[];
}

export interface ReservationResult {
  /**
   * Where each ORDER LINE's stock came from, for OrderItem display. A
   * bundle line appears only when all its components came from one place;
   * split across outlets there is no single honest answer, so it is
   * omitted rather than guessed.
   */
  outletByOrderLine: Map<string, string>;
  /**
   * The stock that actually moved. createOrder writes these as
   * OrderStockMovement rows, and capture/release read them back — a
   * bundle variant has no Inventory row, so OrderItem cannot be the
   * ledger once bundles exist.
   */
  movements: Array<{
    variantId: string;
    outletId: string;
    quantity: number;
  }>;
}

/**
 * Expand order lines into the stock that actually has to move.
 *
 * A bundle holds no inventory of its own — buying one "Beginner Set" moves a
 * pothos, a pot and a bag of soil. Quantities are multiplied through and
 * merged, so two bundles that share a component reserve that component once,
 * for the combined amount, rather than racing each other line by line. A
 * component inherits its bundle's sources.
 */
async function expandToStockLines(
  tx: TxClient,
  items: ReservationLineItem[]
): Promise<ReservationLineItem[]> {
  const bundleIds = items.map((i) => i.variantId);
  const components = await tx.bundleComponent.findMany({
    where: { bundleVariantId: { in: bundleIds } },
    include: {
      componentVariant: {
        select: { id: true, product: { select: { name: true } }, name: true },
      },
    },
  });

  if (components.length === 0) return items;

  const byBundle = new Map<string, typeof components>();
  for (const c of components) {
    const list = byBundle.get(c.bundleVariantId) ?? [];
    list.push(c);
    byBundle.set(c.bundleVariantId, list);
  }

  const merged = new Map<string, ReservationLineItem>();
  const add = (line: ReservationLineItem) => {
    const existing = merged.get(line.variantId);
    if (existing) existing.quantity += line.quantity;
    else merged.set(line.variantId, { ...line });
  };

  for (const item of items) {
    const parts = byBundle.get(item.variantId);
    if (!parts) {
      add(item);
      continue;
    }
    for (const part of parts) {
      add({
        variantId: part.componentVariantId,
        quantity: part.quantity * item.quantity,
        // Name the component, not the bundle: "Snake Plant is out of stock"
        // tells an operator which shelf is empty.
        productName: `${part.componentVariant.product.name} — ${part.componentVariant.name}`,
        sources: item.sources,
      });
    }
  }

  return [...merged.values()];
}

/**
 * Reserve stock for every line item of an order, INSIDE the caller's
 * transaction. Each `updateMany` is a single conditional UPDATE
 * ("... WHERE available >= quantity AND listingStatus = 'APPROVED'"), so the
 * check-then-decrement is atomic under concurrent transactions: two
 * customers cannot both take the last plant.
 *
 * Each line tries its sources in order and takes the first that can cover it
 * on its own. Bundle lines are expanded to their components first, so what
 * gets reserved is the stock that actually leaves a shelf.
 *
 * ponytail: per-line choice, no grouping — a cart can split across outlets
 * without the customer being shown it. The Phase 3 router (route()) replaces
 * this with fewest-deliveries grouping shown at checkout.
 *
 * Throws — naming the product — the moment any line can't be satisfied.
 * Because this runs inside the caller's transaction, that throw rolls back
 * every reservation already made for this order: no partial reservation.
 */
export async function reserveOrderInventory(
  tx: TxClient,
  orderItems: ReservationLineItem[]
): Promise<ReservationResult> {
  const outletByVariant = new Map<string, string>();
  const items = await expandToStockLines(tx, orderItems);

  for (const item of items) {
    let reserved = false;
    for (const outletId of item.sources) {
      const result = await tx.inventory.updateMany({
        where: {
          variantId: item.variantId,
          outletId,
          listingStatus: "APPROVED",
          available: { gte: item.quantity },
        },
        data: {
          available: { decrement: item.quantity },
          reserved: { increment: item.quantity },
        },
      });
      if (result.count > 0) {
        outletByVariant.set(item.variantId, outletId);
        reserved = true;
        break;
      }
    }

    if (!reserved) {
      throw new UserError(
        item.sources.length === 0
          ? `${item.productName} doesn't deliver to this address`
          : `${item.productName} is out of stock`
      );
    }
  }

  // Map each order line back to an outlet for display. A non-bundle line is
  // its own variant; a bundle line takes its components' outlet only when
  // they all agree.
  const components = await tx.bundleComponent.findMany({
    where: { bundleVariantId: { in: orderItems.map((i) => i.variantId) } },
    select: { bundleVariantId: true, componentVariantId: true },
  });
  const partsOf = new Map<string, string[]>();
  for (const c of components) {
    partsOf.set(c.bundleVariantId, [
      ...(partsOf.get(c.bundleVariantId) ?? []),
      c.componentVariantId,
    ]);
  }

  const outletByOrderLine = new Map<string, string>();
  for (const line of orderItems) {
    const parts = partsOf.get(line.variantId);
    if (!parts) {
      const outlet = outletByVariant.get(line.variantId);
      if (outlet) outletByOrderLine.set(line.variantId, outlet);
      continue;
    }
    const outlets = new Set(parts.map((p) => outletByVariant.get(p)).filter(Boolean));
    if (outlets.size === 1) {
      outletByOrderLine.set(line.variantId, [...outlets][0] as string);
    }
  }

  return {
    outletByOrderLine,
    movements: [...outletByVariant.entries()].map(([variantId, outletId]) => ({
      variantId,
      outletId,
      quantity: items.find((i) => i.variantId === variantId)!.quantity,
    })),
  };
}

/**
 * Payment success: convert a RESERVED order's reservation into a sale
 * (decrement `reserved` — `available` was already decremented at order
 * creation). Idempotent on Order.inventoryStatus: the client-side
 * verifyPayment and the Cashfree webhook can both fire for the same
 * payment, and only the first to flip it from "RESERVED" does anything —
 * the flip is a conditional update, so two racing calls can't both win.
 */
export async function captureOrderInventory(orderId: string): Promise<void> {
  const captured = await prisma.$transaction(async (tx) => {
    const won = await tx.order.updateMany({
      where: { id: orderId, inventoryStatus: "RESERVED" },
      data: { inventoryStatus: "CAPTURED" },
    });
    if (won.count === 0) return [];

    // The stock ledger, not the customer-facing lines: a bundle line has no
    // Inventory row of its own.
    const moves = await tx.orderStockMovement.findMany({
      where: { orderId },
      select: { variantId: true, outletId: true, quantity: true },
    });
    for (const move of moves) {
      await tx.inventory.updateMany({
        where: {
          variantId: move.variantId,
          outletId: move.outletId,
        },
        data: { reserved: { decrement: move.quantity } },
      });
    }
    return moves;
  });
  // The sale is committed; a failed warning must not fail the payment path.
  await warnLowStock(captured).catch((error) => console.warn("[inventory] low-stock warning failed", orderId, error));
}

/**
 * After a sale: tell whoever restocks each shelf this order took below its
 * low-stock line. Only the order that crossed it says so — `available` fell
 * when the order reserved, so the line was crossed if it was above the
 * threshold before this order's quantity came off.
 */
async function warnLowStock(moves: Array<{ variantId: string; outletId: string; quantity: number }>) {
  for (const move of moves) {
    const row = await prisma.inventory.findUnique({
      where: { variantId_outletId: { variantId: move.variantId, outletId: move.outletId } },
      select: {
        available: true,
        lowStockThreshold: true,
        outlet: { select: { slug: true, type: true } },
        variant: { select: { name: true, product: { select: { name: true } } } },
      },
    });
    if (!row || row.available > row.lowStockThreshold || row.available + move.quantity <= row.lowStockThreshold) continue;

    const label = `${row.variant.product.name} (${row.variant.name})`;
    const title = row.available <= 0 ? `Out of stock: ${label}` : `Running low: ${label} (${row.available} left)`;
    const message =
      row.available <= 0
        ? "The last one just sold. Customers can't order it from you until you restock."
        : `At or below your low-stock line of ${row.lowStockThreshold}. Restock before it runs out.`;
    const restock = `/outlet/${row.outlet.slug}/stock`;
    await notifyOutletTeam(move.outletId, "outlet_stock:update", {
      type: "STOCK",
      title,
      message,
      link: restock,
      actions: [{ label: "Restock", href: restock }],
    });
    if (row.outlet.type === "OWN") {
      const open = `/admin/stock?outlet=${move.outletId}&level=low`;
      await notifyStaff("inventory:adjust", {
        type: "STOCK",
        title,
        message,
        link: open,
        actions: [{ label: "Open stock", href: open }],
      });
    }
  }
}

/**
 * Payment failure, cancellation, or a stale-PENDING sweep: give stock back.
 * From RESERVED, moves `reserved` -> `available`. From CAPTURED (an order
 * that had already been paid — stock already sold out of `reserved` — and
 * is now being cancelled), the stock goes straight back into `available`.
 * Idempotent: a RELEASED order (or one with no reservation at all, e.g.
 * pre-existing rows) is left untouched.
 */
export async function releaseOrderInventory(orderId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({
      where: { id: orderId },
      select: {
        inventoryStatus: true,
        stockMovements: {
          select: { variantId: true, outletId: true, quantity: true, deliveryId: true },
        },
      },
    });
    if (!order || order.inventoryStatus === "RELEASED") return;
    if (order.inventoryStatus === "RESERVED" || order.inventoryStatus === "CAPTURED") {
      await logStock(
        tx,
        order.stockMovements.map((m) => ({
          outletId: m.outletId,
          variantId: m.variantId,
          change: m.quantity,
          kind: STOCK_MOVE_KINDS.ORDER_RELEASED,
          orderId,
          deliveryId: m.deliveryId,
        }))
      );
    }

    for (const move of order.stockMovements) {
      if (order.inventoryStatus === "RESERVED") {
        await tx.inventory.updateMany({
          where: {
            variantId: move.variantId,
            outletId: move.outletId,
          },
          data: {
            available: { increment: move.quantity },
            reserved: { decrement: move.quantity },
          },
        });
      } else if (order.inventoryStatus === "CAPTURED") {
        await tx.inventory.updateMany({
          where: {
            variantId: move.variantId,
            outletId: move.outletId,
          },
          data: { available: { increment: move.quantity } },
        });
      }
    }

    await tx.order.update({
      where: { id: orderId },
      data: { inventoryStatus: "RELEASED" },
    });
  });
}

/**
 * Release + cancel a bounded batch of PENDING orders whose reservation has
 * gone stale (older than RESERVATION_TIMEOUT_MINUTES). Used by both the
 * `/api/cron/release-reservations` route (the authoritative sweep a
 * scheduler calls) and a lazy best-effort sweep on order creation, so stock
 * doesn't stay locked for the full cron interval in environments without a
 * scheduler wired up. Returns the number of orders released.
 */
export async function sweepStaleReservations(limit = 25): Promise<number> {
  const cutoff = new Date(Date.now() - RESERVATION_TIMEOUT_MINUTES * 60 * 1000);

  const stale = await prisma.order.findMany({
    where: {
      status: "PENDING",
      inventoryStatus: "RESERVED",
      createdAt: { lt: cutoff },
    },
    select: { id: true },
    take: limit,
  });

  let released = 0;
  for (const order of stale) {
    if (await cancelUnpaidOrder(order.id, "Reservation expired")) released++;
  }

  return released;
}

/**
 * Close an order nobody has paid for. The order is cancelled first,
 * conditionally: a payment confirming at this moment moves it out of PENDING
 * and this loses (returns false), so a paid order's stock is never put back on
 * sale. Money that lands after it is late, and refunded in full
 * (confirmCheckoutPayment).
 */
export async function cancelUnpaidOrder(orderId: string, reason: string): Promise<boolean> {
  const won = await prisma.order.updateMany({
    where: { id: orderId, status: "PENDING" },
    data: { status: "CANCELLED", cancelledAt: new Date(), cancellationReason: reason },
  });
  if (won.count === 0) return false;
  await prisma.orderStatusEvent.create({ data: { orderId, status: "CANCELLED" } });
  await releaseOrderInventory(orderId);
  await prisma.delivery.updateMany({
    where: { orderId, status: "AWAITING_PAYMENT" },
    data: { status: "CANCELLED", closeReason: reason },
  });
  await releaseOrderBenefits(orderId);
  await closeUnpaidCheckout(orderId);
  return true;
}

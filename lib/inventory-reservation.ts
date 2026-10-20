import "server-only";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { RESERVATION_TIMEOUT_MINUTES } from "@/lib/constants";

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
      throw new Error(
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
 * verifyPayment and the razorpay webhook can both fire for the same
 * payment, and only the first to observe status "RESERVED" does anything.
 */
export async function captureOrderInventory(orderId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({
      where: { id: orderId },
      select: {
        inventoryStatus: true,
        // The stock ledger, not the customer-facing lines: a bundle line
        // has no Inventory row of its own.
        stockMovements: {
          select: { variantId: true, outletId: true, quantity: true },
        },
      },
    });
    if (!order || order.inventoryStatus !== "RESERVED") return;

    for (const move of order.stockMovements) {
      await tx.inventory.updateMany({
        where: {
          variantId: move.variantId,
          outletId: move.outletId,
        },
        data: { reserved: { decrement: move.quantity } },
      });
    }

    await tx.order.update({
      where: { id: orderId },
      data: { inventoryStatus: "CAPTURED" },
    });
  });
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
          select: { variantId: true, outletId: true, quantity: true },
        },
      },
    });
    if (!order || order.inventoryStatus === "RELEASED") return;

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

  for (const order of stale) {
    await releaseOrderInventory(order.id);
    await prisma.delivery.updateMany({
      where: { orderId: order.id, status: "AWAITING_PAYMENT" },
      data: { status: "CANCELLED", closeReason: "Reservation expired" },
    });
    await prisma.order.update({
      where: { id: order.id },
      data: {
        status: "CANCELLED",
        cancelledAt: new Date(),
        cancellationReason: "Reservation expired",
      },
    });
  }

  return stale.length;
}

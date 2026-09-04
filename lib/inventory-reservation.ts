import "server-only";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { RESERVATION_TIMEOUT_MINUTES } from "@/lib/constants";

type TxClient = Prisma.TransactionClient;

export interface ReservationLineItem {
  variantId: string;
  quantity: number;
  productName: string;
}

/**
 * Reserve stock for every line item of an order, INSIDE the caller's
 * transaction (docs/REMAINING_FEATURES.md §2.5). Each `updateMany` is a
 * single conditional UPDATE ("... WHERE available >= quantity"), so the
 * check-then-decrement is atomic under concurrent transactions — no
 * separate read-then-write race window.
 *
 * QUICK orders draw only from the zone's fulfilment location — the same
 * location lib/delivery-availability.ts already promised the customer
 * stock at. STANDARD orders prefer that location too, falling back
 * deterministically to whichever location holds the most available stock
 * (ties broken by location id) so repeated runs over the same data always
 * pick the same place.
 *
 * Throws — naming the product — the moment any line can't be satisfied.
 * Because this runs inside the caller's transaction, that throw rolls back
 * every reservation already made for this order: no partial reservation.
 */
export async function reserveOrderInventory(
  tx: TxClient,
  commerceMode: string,
  items: ReservationLineItem[],
  preferredLocationId: string | undefined
): Promise<Map<string, string>> {
  const locationByVariant = new Map<string, string>();

  for (const item of items) {
    if (commerceMode === "QUICK") {
      if (!preferredLocationId) {
        throw new Error(
          `${item.productName} is not available for Quick delivery in your area`
        );
      }
      const result = await tx.inventory.updateMany({
        where: {
          variantId: item.variantId,
          fulfilmentLocationId: preferredLocationId,
          available: { gte: item.quantity },
        },
        data: {
          available: { decrement: item.quantity },
          reserved: { increment: item.quantity },
        },
      });
      if (result.count === 0) {
        throw new Error(`${item.productName} is out of stock`);
      }
      locationByVariant.set(item.variantId, preferredLocationId);
      continue;
    }

    // STANDARD: prefer the resolved zone's location if it can cover this
    // line on its own.
    if (preferredLocationId) {
      const result = await tx.inventory.updateMany({
        where: {
          variantId: item.variantId,
          fulfilmentLocationId: preferredLocationId,
          available: { gte: item.quantity },
        },
        data: {
          available: { decrement: item.quantity },
          reserved: { increment: item.quantity },
        },
      });
      if (result.count > 0) {
        locationByVariant.set(item.variantId, preferredLocationId);
        continue;
      }
    }

    // Fall back to the location with the most available stock. Ordering by
    // (available desc, fulfilmentLocationId asc) before attempting each
    // candidate keeps the choice deterministic even if a later candidate
    // loses a race to another transaction.
    const candidates = await tx.inventory.findMany({
      where: { variantId: item.variantId, available: { gte: item.quantity } },
      orderBy: [{ available: "desc" }, { fulfilmentLocationId: "asc" }],
    });

    let reserved = false;
    for (const candidate of candidates) {
      const result = await tx.inventory.updateMany({
        where: {
          variantId: item.variantId,
          fulfilmentLocationId: candidate.fulfilmentLocationId,
          available: { gte: item.quantity },
        },
        data: {
          available: { decrement: item.quantity },
          reserved: { increment: item.quantity },
        },
      });
      if (result.count > 0) {
        locationByVariant.set(item.variantId, candidate.fulfilmentLocationId);
        reserved = true;
        break;
      }
    }

    if (!reserved) {
      throw new Error(`${item.productName} is out of stock`);
    }
  }

  return locationByVariant;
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
        items: { select: { variantId: true, fulfilmentLocationId: true, quantity: true } },
      },
    });
    if (!order || order.inventoryStatus !== "RESERVED") return;

    for (const item of order.items) {
      if (!item.fulfilmentLocationId) continue;
      await tx.inventory.updateMany({
        where: {
          variantId: item.variantId,
          fulfilmentLocationId: item.fulfilmentLocationId,
        },
        data: { reserved: { decrement: item.quantity } },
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
        items: { select: { variantId: true, fulfilmentLocationId: true, quantity: true } },
      },
    });
    if (!order || order.inventoryStatus === "RELEASED") return;

    for (const item of order.items) {
      if (!item.fulfilmentLocationId) continue;
      if (order.inventoryStatus === "RESERVED") {
        await tx.inventory.updateMany({
          where: {
            variantId: item.variantId,
            fulfilmentLocationId: item.fulfilmentLocationId,
          },
          data: {
            available: { increment: item.quantity },
            reserved: { decrement: item.quantity },
          },
        });
      } else if (order.inventoryStatus === "CAPTURED") {
        await tx.inventory.updateMany({
          where: {
            variantId: item.variantId,
            fulfilmentLocationId: item.fulfilmentLocationId,
          },
          data: { available: { increment: item.quantity } },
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

import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";

/** Why an outlet's shelf count changed. */
export const STOCK_MOVE_KINDS = {
  /** An online order took it (reserved at checkout, out of the sellable count). */
  ONLINE_ORDER: "ONLINE_ORDER",
  /** An online order's stock came back: cancelled, expired, moved to another outlet. */
  ORDER_RELEASED: "ORDER_RELEASED",
  /** Sold in the shop, recorded on the Counter sales page. */
  COUNTER_SALE: "COUNTER_SALE",
  /** A counter sale entered by mistake was voided; the stock is back. */
  COUNTER_SALE_VOID: "COUNTER_SALE_VOID",
  /** Someone counted the shelf and typed the new number. */
  COUNT: "COUNT",
  /** Counts uploaded from the stock spreadsheet. */
  CSV_IMPORT: "CSV_IMPORT",
  /** Peace Nursery staff corrected it. */
  ADJUST: "ADJUST",
  /** The opening count of a new product, size or listing. */
  NEW_LINE: "NEW_LINE",
} as const;
export type StockMoveKind = (typeof STOCK_MOVE_KINDS)[keyof typeof STOCK_MOVE_KINDS];

export const STOCK_MOVE_LABELS: Record<string, string> = {
  ONLINE_ORDER: "Online order",
  ORDER_RELEASED: "Back from an order",
  COUNTER_SALE: "Counter sale",
  COUNTER_SALE_VOID: "Counter sale voided",
  COUNT: "Counted",
  CSV_IMPORT: "Spreadsheet count",
  ADJUST: "Corrected by Peace Nursery",
  NEW_LINE: "Opening stock",
};

export type StockMove = {
  outletId: string;
  variantId: string;
  change: number;
  kind: StockMoveKind;
  orderId?: string | null;
  deliveryId?: string | null;
  saleId?: string | null;
  userId?: string | null;
  note?: string | null;
};

/**
 * Write stock movements. Call it in the same transaction as the change when
 * there is one, so the history can't disagree with the count. Zero changes
 * are dropped.
 */
export async function logStock(db: Prisma.TransactionClient | typeof prisma, moves: StockMove[]) {
  const data = moves.filter((m) => m.change !== 0);
  if (data.length) await db.stockMovement.createMany({ data });
}

/**
 * Delivery statuses whose stock is paid for but still physically at the
 * outlet: captured (so out of `reserved`) and not yet out the door, or back
 * after a failed attempt. AWAITING_PAYMENT is the gap between capture and the
 * offer.
 */
const COMMITTED_STATUSES = ["AWAITING_PAYMENT", "OFFERED", "ACCEPTED", "PREPARING", "READY", "DELIVERY_FAILED"];

/**
 * Per variant, units on this outlet's paid deliveries that haven't left yet.
 * They're in neither `available` nor `reserved`, so the shelf holds
 * available + reserved + committed. One grouped query.
 */
export async function committedStock(outletId: string, variantIds?: string[], db: Prisma.TransactionClient = prisma) {
  const rows = await db.orderStockMovement.groupBy({
    by: ["variantId"],
    where: {
      outletId,
      ...(variantIds ? { variantId: { in: variantIds } } : {}),
      order: { inventoryStatus: "CAPTURED" },
      delivery: { status: { in: COMMITTED_STATUSES } },
    },
    _sum: { quantity: true },
  });
  return new Map(rows.map((r) => [r.variantId, r._sum.quantity ?? 0]));
}

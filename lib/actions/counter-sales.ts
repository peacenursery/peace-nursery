"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { requireOutlet } from "@/lib/outlet-guard";
import { recordAudit } from "@/lib/audit";
import { idSchema } from "@/lib/validation";
import { guardInput } from "@/lib/validation/request-guard";
import { committedStock, logStock, STOCK_MOVE_KINDS } from "@/lib/stock-ledger";
import { CART_CODE } from "@/lib/in-shop";
import { UserError } from "@/lib/user-error";

const PAYMENT_MODES = ["CASH", "UPI", "CARD", "OTHER"] as const;

const saleSchema = z.object({
  items: z
    .array(
      z.object({
        variantId: idSchema,
        quantity: z.number().int().min(1, "At least 1").max(10_000),
        unitPrice: z.number().min(0).max(1_000_000),
      })
    )
    .min(1, "Add at least one item")
    .max(50, "At most 50 lines in one sale"),
  customerName: z.string().trim().max(120).optional(),
  customerPhone: z
    .string()
    .trim()
    .max(20)
    .regex(/^[+\d\s-]*$/, "Phone numbers only")
    .optional(),
  paymentMode: z.enum(PAYMENT_MODES),
  note: z.string().trim().max(300).optional(),
  /** The customer's in-shop cart this bills: it can be billed once. */
  shopCartCode: z.string().regex(CART_CODE).optional(),
});

/**
 * "Only 2 of X free to sell here; 3 more are held for orders." A counter sale
 * only ever takes free stock, and what's held covers orders already placed:
 * reserved, plus paid ones not yet out the door (committedStock).
 */
async function notEnough(tx: Prisma.TransactionClient, outletId: string, variantId: string, name: string) {
  const [row, committed] = await Promise.all([
    tx.inventory.findUnique({ where: { variantId_outletId: { variantId, outletId } }, select: { available: true, reserved: true } }),
    committedStock(outletId, [variantId], tx),
  ]);
  const held = (row?.reserved ?? 0) + (committed.get(variantId) ?? 0);
  return `Only ${row?.available ?? 0} of ${name} free to sell here${held ? `; ${held} more ${held === 1 ? "is" : "are"} held for orders` : ""}`;
}

/**
 * A sale made in the shop: takes the items off this outlet's sellable count,
 * so the platform never sells what already left the shelf, and keeps who
 * bought what in the stock history. Every line must be in stock; nothing is
 * taken unless all of it can be.
 */
export async function recordCounterSale(slug: string, input: z.input<typeof saleSchema>) {
  const access = await requireOutlet(slug, "outlet_stock", "update");
  const sale = guardInput(saleSchema, input ?? {});
  const outletId = access.outlet.id;

  // One line per item, so "2 + 1 of the same pot" can't slip past the stock check.
  const lines = new Map<string, { variantId: string; quantity: number; unitPrice: number }>();
  for (const l of sale.items) {
    const seen = lines.get(l.variantId);
    lines.set(l.variantId, seen ? { ...seen, quantity: seen.quantity + l.quantity } : { ...l });
  }

  const stock = await prisma.inventory.findMany({
    where: { outletId, variantId: { in: [...lines.keys()] } },
    select: { variantId: true, variant: { select: { name: true, product: { select: { name: true } } } } },
  });
  const nameOf = new Map(stock.map((s) => [s.variantId, `${s.variant.product.name} — ${s.variant.name}`]));
  for (const id of lines.keys()) if (!nameOf.has(id)) throw new UserError("One of those items isn't stocked here");

  const total = [...lines.values()].reduce((n, l) => n + l.quantity * l.unitPrice, 0);
  const created = await prisma.$transaction(async (tx) => {
    const cart = sale.shopCartCode ? { code: sale.shopCartCode, outletId } : null;
    if (cart) {
      // Taken first: a second till, or the customer paying online, loses here.
      const won = await tx.shopCart.updateMany({ where: { ...cart, status: "OPEN" }, data: { status: "BILLED" } });
      if (won.count === 0) throw new UserError("That cart is already billed, or the customer is paying for it online");
    }
    for (const l of lines.values()) {
      // Conditional decrement: an online order taking the last one meanwhile wins.
      const won = await tx.inventory.updateMany({
        where: { outletId, variantId: l.variantId, available: { gte: l.quantity } },
        data: { available: { decrement: l.quantity } },
      });
      if (won.count === 0) throw new UserError(await notEnough(tx, outletId, l.variantId, nameOf.get(l.variantId)!));
    }
    const row = await tx.counterSale.create({
      data: {
        outletId,
        customerName: sale.customerName || null,
        customerPhone: sale.customerPhone || null,
        paymentMode: sale.paymentMode,
        note: sale.note || null,
        total: Math.round(total * 100) / 100,
        recordedBy: access.userId,
        items: {
          create: [...lines.values()].map((l) => ({
            variantId: l.variantId,
            name: nameOf.get(l.variantId)!,
            quantity: l.quantity,
            unitPrice: l.unitPrice,
          })),
        },
      },
      select: { id: true, number: true },
    });
    if (cart) await tx.shopCart.updateMany({ where: cart, data: { saleId: row.id } });
    await logStock(
      tx,
      [...lines.values()].map((l) => ({
        outletId,
        variantId: l.variantId,
        change: -l.quantity,
        kind: STOCK_MOVE_KINDS.COUNTER_SALE,
        saleId: row.id,
        userId: access.userId,
      }))
    );
    return row;
  });

  await recordAudit({
    action: "CREATED",
    resource: "counter_sale",
    resourceId: created.id,
    newData: { outletId, total, lines: lines.size },
  });
  revalidatePath(`/outlet/${slug}`, "layout");
  return { id: created.id, number: created.number };
}

/**
 * Undo a counter sale entered by mistake: its items go back on the shelf and
 * the sale stays in the list, struck through, with who voided it and why.
 */
export async function voidCounterSale(slug: string, saleId: string, reason: string) {
  const access = await requireOutlet(slug, "outlet_stock", "update");
  const id = guardInput(idSchema, saleId);
  const why = guardInput(z.string().trim().min(3, "Say why, in a few words").max(200), reason);

  await prisma.$transaction(async (tx) => {
    const won = await tx.counterSale.updateMany({
      where: { id, outletId: access.outlet.id, voidedAt: null },
      data: { voidedAt: new Date(), voidedBy: access.userId, voidReason: why },
    });
    if (won.count === 0) throw new UserError("That sale is already voided or isn't this outlet's");
    const items = await tx.counterSaleItem.findMany({ where: { saleId: id }, select: { variantId: true, quantity: true } });
    for (const i of items) {
      await tx.inventory.updateMany({
        where: { outletId: access.outlet.id, variantId: i.variantId },
        data: { available: { increment: i.quantity } },
      });
    }
    await logStock(
      tx,
      items.map((i) => ({
        outletId: access.outlet.id,
        variantId: i.variantId,
        change: i.quantity,
        kind: STOCK_MOVE_KINDS.COUNTER_SALE_VOID,
        saleId: id,
        userId: access.userId,
        note: why,
      }))
    );
  });
  await recordAudit({ action: "UPDATED", resource: "counter_sale", resourceId: id, newData: { voided: true, reason: why } });
  revalidatePath(`/outlet/${slug}`, "layout");
}

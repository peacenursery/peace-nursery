import "server-only";
import { randomBytes, randomInt } from "node:crypto";
import { cookies } from "next/headers";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { toPaise } from "@/lib/commerce/money";
import { categoryRatesOf, resolveTerms } from "@/lib/commission";
import { SELL_CHANNELS } from "@/lib/constants";
import { reserveForDelivery } from "@/lib/deliveries";
import { sweepStaleReservations } from "@/lib/inventory-reservation";
import { generateOrderNumber, refuseTooManyOrders } from "@/lib/order-rules";
import { supplyPriceViable } from "@/lib/delivery-availability";
import { UserError } from "@/lib/user-error";

/**
 * Buying inside a shop: scan a size's QR, see that shop's price, fill a cart
 * that belongs to that shop, then pay at the counter or online and collect it.
 * None of it touches the online cart, coupons or points, and the only order it
 * can make is a PICKUP with no address, so an in-shop price can't be delivered.
 */

const COOKIE = "pn_shop";
/** A visit lasts this long after the last thing added. */
export const VISIT_HOURS = 4;
const visitEnds = () => new Date(Date.now() + VISIT_HOURS * 3_600_000);
/** No 0/O or 1/I/L: a cashier reads it off a phone. */
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const CART_CODE = /^[2-9A-HJ-KM-NP-Z]{6}$/;

/** A size a shop may sell from its QR. */
export const SOLD_IN_SHOP = {
  listingStatus: "APPROVED",
  outlet: { status: "ACTIVE" },
  variant: { isActive: true, isBundle: false, product: { status: "PUBLISHED", sellChannel: { not: SELL_CHANNELS.ONLINE } } },
} satisfies Prisma.InventoryWhereInput;

type Money = Prisma.Decimal | number | null;
/** The shop's own price, else the product's in-shop price, else the online price. */
export const shopPriceOf = (row: { shopPrice: Money; variant: { shopPrice: Money; price: Money } }) =>
  Number(row.shopPrice ?? row.variant.shopPrice ?? row.variant.price);

/** What a QR opens, or null when that size isn't sold in that shop now. */
export async function scannedItem(code: string) {
  if (!/^[a-f0-9]{12}$/.test(code)) return null;
  const row = await prisma.inventory.findFirst({
    where: { ...SOLD_IN_SHOP, qrCode: code },
    include: {
      outlet: { select: { id: true, slug: true, name: true, city: true } },
      variant: {
        include: {
          product: { include: { media: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }] }, ownerOutlet: { select: { name: true } } } },
        },
      },
    },
  });
  if (!row) return null;
  const sizes = await prisma.inventory.findMany({
    where: { ...SOLD_IN_SHOP, outletId: row.outletId, variant: { ...SOLD_IN_SHOP.variant, productId: row.variant.productId } },
    select: { qrCode: true, available: true, shopPrice: true, variant: { select: { name: true, price: true, shopPrice: true, sortOrder: true } } },
  });
  sizes.sort((a, b) => a.variant.sortOrder - b.variant.sortOrder);
  return { ...row, price: shopPriceOf(row), sizes: sizes.map((s) => ({ code: s.qrCode, name: s.variant.name, price: shopPriceOf(s), available: s.available })) };
}

async function visitor(): Promise<string | null> {
  const v = (await cookies()).get(COOKIE)?.value;
  return v && /^[a-f0-9]{32}$/.test(v) ? v : null;
}

const CART_INCLUDE = {
  items: { orderBy: { id: "asc" as const } },
  outlet: { select: { id: true, slug: true, name: true, addressLine1: true, city: true, type: true } },
  sale: { select: { number: true, total: true, voidedAt: true } },
  order: { select: { id: true, status: true, orderNumber: true, userId: true } },
};
type CartRow = Prisma.ShopCartGetPayload<{ include: typeof CART_INCLUDE }>;

/** A cart's lines at today's in-shop prices, with what's stopping each one. */
export async function shopCartLines(cart: Pick<CartRow, "outletId" | "items">) {
  const rows = await prisma.inventory.findMany({
    where: { outletId: cart.outletId, variantId: { in: cart.items.map((i) => i.variantId) } },
    include: {
      outlet: { select: { status: true } },
      variant: {
        include: {
          product: {
            include: {
              media: { where: { isPrimary: true }, take: 1 },
              categories: { select: { category: { select: { commissionRate: true, ownerOutletId: true, parent: { select: { commissionRate: true } } } } } },
            },
          },
        },
      },
    },
  });
  return cart.items.flatMap((item) => {
    const row = rows.find((r) => r.variantId === item.variantId);
    if (!row) return [];
    const { product } = row.variant;
    const sold =
      row.listingStatus === "APPROVED" && row.outlet.status === "ACTIVE" && row.variant.isActive && product.status === "PUBLISHED" && product.sellChannel !== SELL_CHANNELS.ONLINE;
    return [
      {
        id: item.id,
        variantId: item.variantId,
        quantity: item.quantity,
        name: product.name,
        size: row.variant.name,
        code: row.qrCode,
        image: product.media[0]?.url ?? null,
        price: shopPriceOf(row),
        available: row.available,
        problem: !sold ? "Not sold here any more" : row.available < item.quantity ? (row.available > 0 ? `Only ${row.available} left` : "Sold out") : null,
        row,
      },
    ];
  });
}

/** This phone's cart in a shop: the open one, or the one it just paid for. */
export async function myShopCart(slug: string) {
  const who = await visitor();
  if (!who) return null;
  const cart = await prisma.shopCart.findFirst({
    where: { visitor: who, outlet: { slug }, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
    include: CART_INCLUDE,
  });
  return cart && { ...cart, lines: await shopCartLines(cart) };
}

/** The open cart a cashier's code names, in their own shop. */
export async function cartForCashier(outletId: string, code: string) {
  const cart = await prisma.shopCart.findFirst({ where: { code, outletId }, include: CART_INCLUDE });
  if (!cart) return { error: "No cart with that code in this shop. Ask the customer to open their cart again." };
  if (cart.status === "BILLED") return { error: `That cart is already billed${cart.sale ? ` as CS-${cart.sale.number}` : ""}.` };
  if (cart.status === "ORDERED") return { error: "The customer is paying for that cart online. Look for it in Orders." };
  if (cart.expiresAt <= new Date()) return { error: "That cart has expired. Ask the customer to scan the items again." };
  return { cart: { code, lines: await shopCartLines(cart) } };
}

/** This phone's visit, started or carried on for another four hours. */
async function keepVisit(): Promise<string> {
  const who = (await visitor()) ?? randomBytes(16).toString("hex");
  (await cookies()).set(COOKIE, who, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: VISIT_HOURS * 3600,
  });
  return who;
}

/** For the QR report. The same phone and size within 30 minutes counts once. */
async function noteQrEvent(db: Prisma.TransactionClient, kind: "SCAN" | "ADD", who: string, item: { outletId: string; variantId: string }) {
  const event = { kind, visitor: who, outletId: item.outletId, variantId: item.variantId };
  const recent = await db.qrEvent.findFirst({ where: { ...event, createdAt: { gte: new Date(Date.now() - 30 * 60_000) } }, select: { id: true } });
  if (!recent) await db.qrEvent.create({ data: event });
}

export async function recordScan(code: string) {
  const item = await scannedItem(code);
  if (item) await noteQrEvent(prisma, "SCAN", await keepVisit(), item);
}

/** Put a scanned size in this phone's cart for that shop, starting one if needed. */
export async function addScanned(code: string, quantity: number) {
  const item = await scannedItem(code);
  if (!item) throw new UserError("This isn't sold here any more");
  const who = await keepVisit();
  await prisma.$transaction(async (tx) => {
    // Two quick taps must not start two carts.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('shop-cart:' || ${who} || ${item.outletId}))`;
    const open = await tx.shopCart.findFirst({
      where: { visitor: who, outletId: item.outletId, status: "OPEN", expiresAt: { gt: new Date() } },
      include: { items: true },
    });
    const line = open?.items.find((i) => i.variantId === item.variantId);
    const wanted = (line?.quantity ?? 0) + quantity;
    if (wanted > item.available) {
      throw new UserError(item.available > 0 ? `Only ${item.available} left here${line ? `, and ${line.quantity} ${line.quantity === 1 ? "is" : "are"} in your cart` : ""}` : "Sold out here");
    }
    await noteQrEvent(tx, "ADD", who, item);
    if (!open) {
      await tx.shopCart.create({
        data: {
          visitor: who,
          outletId: item.outletId,
          code: Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join(""),
          expiresAt: visitEnds(),
          items: { create: { variantId: item.variantId, quantity } },
        },
      });
      return;
    }
    if (!line && open.items.length >= 50) throw new UserError("That's 50 different items. Pay for these first.");
    await tx.shopCartItem.upsert({
      where: { cartId_variantId: { cartId: open.id, variantId: item.variantId } },
      create: { cartId: open.id, variantId: item.variantId, quantity },
      update: { quantity: wanted },
    });
    await tx.shopCart.update({ where: { id: open.id }, data: { expiresAt: visitEnds() } });
  });
  return { slug: item.outlet.slug };
}

/** Change a line in this phone's open cart; zero takes it out. */
export async function setScannedQuantity(slug: string, itemId: string, quantity: number) {
  const who = await visitor();
  const where = { id: itemId, cart: { visitor: who ?? "", status: "OPEN", outlet: { slug } } };
  if (quantity <= 0) return void (await prisma.shopCartItem.deleteMany({ where }));
  const item = await prisma.shopCartItem.findFirst({ where, include: { cart: { select: { outletId: true } } } });
  if (!item) throw new UserError("That item isn't in your cart any more");
  const stock = await prisma.inventory.findUnique({
    where: { variantId_outletId: { variantId: item.variantId, outletId: item.cart.outletId } },
    select: { available: true },
  });
  if (quantity > (stock?.available ?? 0)) throw new UserError(`Only ${stock?.available ?? 0} left here`);
  await prisma.shopCartItem.updateMany({ where, data: { quantity } });
}

/**
 * Turn this phone's cart into an unpaid pickup order at the prices shown.
 * Holds the stock like any order does; the sweep gives it back if it's never
 * paid for. No address, no fee, no discounts.
 */
export async function createPickupOrder(slug: string, userId: string, expectedTotal: number) {
  await refuseTooManyOrders(userId);
  await sweepStaleReservations().catch((err) => console.error("sweepStaleReservations failed (non-fatal):", err));
  const cart = await myShopCart(slug);
  if (!cart || cart.status !== "OPEN" || cart.lines.length === 0) throw new UserError("Your cart here is empty. Scan something first.");
  const bad = cart.lines.find((l) => l.problem);
  if (bad) throw new UserError(`${bad.name} (${bad.size}): ${bad.problem}. Change your cart first.`);

  const lines = cart.lines.map((l) => {
    const { product } = l.row.variant;
    const terms = resolveTerms(product, categoryRatesOf(product.categories));
    // A partner is paid its supply price for our products whatever it charges,
    // so one priced too close to that would cost us the difference.
    const partnerSupply = cart.outlet.type === "PARTNER" && !terms;
    if (partnerSupply && (l.row.supplyPrice == null || toPaise(l.price) <= 0 || !supplyPriceViable(product, { outletType: cart.outlet.type, supplyPrice: l.row.supplyPrice }, toPaise(l.price)))) {
      throw new UserError(`${l.name} (${l.size}) can only be paid for at the counter`);
    }
    return { ...l, terms, unitPaise: toPaise(l.price) };
  });
  const totalPaise = lines.reduce((sum, l) => sum + l.unitPaise * l.quantity, 0);
  if (toPaise(expectedTotal) !== totalPaise) throw new UserError("A price just changed. Check your cart and pay again.");
  if (totalPaise <= 0) throw new UserError("There's nothing to pay online. Go to the counter.");

  return prisma.$transaction(async (tx) => {
    const order = await tx.order.create({
      data: {
        orderNumber: generateOrderNumber(),
        deliveryOtp: String(randomInt(0, 10_000)).padStart(4, "0"),
        userId,
        subtotal: totalPaise / 100,
        total: totalPaise / 100,
        inventoryStatus: "RESERVED",
      },
    });
    // The cart's status is the lock: a cashier billing it now, or a second tap, loses.
    const claimed = await tx.shopCart.updateMany({ where: { id: cart.id, status: "OPEN" }, data: { status: "ORDERED", orderId: order.id } });
    if (claimed.count === 0) throw new UserError("This cart was just billed at the counter");
    const delivery = await tx.delivery.create({
      data: { orderId: order.id, outletId: cart.outletId, mode: "PICKUP", fee: 0, etaDaysMin: 0, etaDaysMax: 0 },
    });
    await tx.orderItem.createMany({
      data: lines.map((l) => ({
        orderId: order.id,
        deliveryId: delivery.id,
        outletId: cart.outletId,
        variantId: l.variantId,
        name: `${l.name} — ${l.size}`,
        sku: l.row.variant.sku,
        kind: l.row.variant.product.kind,
        quantity: l.quantity,
        price: l.unitPaise / 100,
        effectivePrice: l.unitPaise / 100,
        total: (l.unitPaise * l.quantity) / 100,
        commissionTerms: l.terms ?? Prisma.DbNull,
      })),
    });
    await reserveForDelivery(tx, {
      orderId: order.id,
      deliveryId: delivery.id,
      outletId: cart.outletId,
      captured: false,
      lines: lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity, productName: l.name })),
    });
    return order;
  });
}

/** An online payment that didn't happen: the same cart, open again. */
export async function reopenShopCart(cartId: string) {
  await prisma.shopCart.updateMany({
    where: { id: cartId, status: "ORDERED", order: { status: "CANCELLED", payments: { none: { status: { in: ["CAPTURED", "REFUNDED"] } } } } },
    data: { status: "OPEN", orderId: null, expiresAt: visitEnds() },
  });
}

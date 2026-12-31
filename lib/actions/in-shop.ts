"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { toPaise } from "@/lib/commerce/money";
import { invalidateOrders } from "@/lib/cache/invalidate";
import { cancelUnpaidOrder } from "@/lib/inventory-reservation";
import { openCheckout, type PaymentInitResult } from "@/lib/confirm-payment";
import { addScanned, createPickupOrder, myShopCart, reopenShopCart, setScannedQuantity } from "@/lib/in-shop";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import { idSchema } from "@/lib/validation";
import { guardInput } from "@/lib/validation/request-guard";
import { UserError } from "@/lib/user-error";

const slugInput = z.string().min(1).max(200);

/** Add what was scanned to this phone's cart for that shop. No sign-in needed. */
export async function addToShopCart(code: string, quantity: number) {
  if (!rateLimit(`shop-cart:${await clientKey()}`, 120, 10 * 60_000)) throw new UserError("Too many taps. Wait a minute and try again.");
  const { slug } = await addScanned(guardInput(z.string().max(20), code), guardInput(z.number().int().min(1).max(100), quantity));
  revalidatePath(`/q/cart/${slug}`);
  return { slug };
}

export async function setShopCartQuantity(slug: string, itemId: string, quantity: number) {
  const shop = guardInput(slugInput, slug);
  await setScannedQuantity(shop, guardInput(idSchema, itemId), guardInput(z.number().int().min(0).max(100), quantity));
  revalidatePath(`/q/cart/${shop}`);
}

/** Pay online now, collect at the counter. Reasons it can't come back as words. */
export async function payForPickup(slug: string, expectedTotal: number): Promise<PaymentInitResult | { error: string }> {
  const session = await auth();
  if (!session?.user?.id) throw new UserError("Sign in to pay online");
  try {
    const order = await createPickupOrder(guardInput(slugInput, slug), session.user.id, guardInput(z.number().min(0).max(10_000_000), expectedTotal));
    return await openCheckout(order, toPaise(Number(order.total)), session.user.id);
  } catch (error) {
    if (!(error instanceof UserError)) throw error;
    return { error: error.message };
  }
}

/** The payment window closed unpaid: drop that order and give the cart back. */
export async function retryShopCart(slug: string) {
  const session = await auth();
  const cart = await myShopCart(guardInput(slugInput, slug));
  if (cart?.status !== "ORDERED" || !cart.order) return;
  if (cart.order.status === "PENDING") {
    if (cart.order.userId !== session?.user?.id) throw new UserError("Sign in with the account you were paying from");
    // If the payment landed just now this does nothing, and the cart shows as paid.
    await cancelUnpaidOrder(cart.order.id, "Payment not completed in the shop");
    invalidateOrders(cart.order.id);
  }
  await reopenShopCart(cart.id);
  revalidatePath(`/q/cart/${cart.outlet.slug}`);
}

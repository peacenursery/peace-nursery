"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { revalidatePath } from "next/cache";

export async function getCart() {
  const session = await auth();
  if (!session?.user?.id) return null;

  return prisma.cart.findUnique({
    where: { userId: session.user.id },
    include: {
      items: {
        include: {
          variant: {
            include: {
              product: {
                include: {
                  media: { where: { isPrimary: true }, take: 1 },
                },
              },
            },
          },
        },
        orderBy: { createdAt: "desc" },
      },
    },
  });
}

export async function getCartItemCount() {
  const session = await auth();
  if (!session?.user?.id) return 0;

  const cart = await prisma.cart.findUnique({
    where: { userId: session.user.id },
    include: { items: { select: { quantity: true } } },
  });

  return cart?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0;
}

export async function addToCart(variantId: string, quantity = 1) {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Not authenticated");

  const cart = await prisma.cart.upsert({
    where: { userId: session.user.id },
    create: { userId: session.user.id },
    update: {},
  });

  const existing = await prisma.cartItem.findUnique({
    where: { cartId_variantId: { cartId: cart.id, variantId } },
  });

  if (existing) {
    await prisma.cartItem.update({
      where: { id: existing.id },
      data: { quantity: existing.quantity + quantity },
    });
  } else {
    await prisma.cartItem.create({
      data: { cartId: cart.id, variantId, quantity },
    });
  }

  revalidatePath("/cart");
  revalidatePath("/");
}

export async function updateCartItemQuantity(itemId: string, quantity: number) {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Not authenticated");

  // Scope by the item's own cart's userId, not just its id — otherwise any
  // signed-in customer can mutate another customer's cart by guessing an
  // item id (IDOR). deleteMany/updateMany with a relation filter does this
  // without a separate fetch-then-compare round trip.
  if (quantity <= 0) {
    const result = await prisma.cartItem.deleteMany({
      where: { id: itemId, cart: { userId: session.user.id } },
    });
    if (result.count === 0) throw new Error("Cart item not found");
  } else {
    const result = await prisma.cartItem.updateMany({
      where: { id: itemId, cart: { userId: session.user.id } },
      data: { quantity },
    });
    if (result.count === 0) throw new Error("Cart item not found");
  }

  revalidatePath("/cart");
}

export async function removeFromCart(itemId: string) {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Not authenticated");

  const result = await prisma.cartItem.deleteMany({
    where: { id: itemId, cart: { userId: session.user.id } },
  });
  if (result.count === 0) throw new Error("Cart item not found");

  revalidatePath("/cart");
}

export async function clearCart() {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Not authenticated");

  const cart = await prisma.cart.findUnique({
    where: { userId: session.user.id },
  });

  if (cart) {
    await prisma.cartItem.deleteMany({ where: { cartId: cart.id } });
  }

  revalidatePath("/cart");
}

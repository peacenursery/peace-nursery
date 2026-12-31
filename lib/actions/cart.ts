"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import { idSchema, parseOrThrow, quantitySchema } from "@/lib/validation";
import { PRODUCT_STATUSES } from "@/lib/constants";
import { UserError } from "@/lib/user-error";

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
                  productType: { select: { slug: true } },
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

  // The header and the mobile nav show this on every page, so it is one
  // aggregate over the cart's items rather than loading the cart and then its
  // items as two queries and summing in JavaScript.
  const total = await prisma.cartItem.aggregate({
    where: { cart: { userId: session.user.id } },
    _sum: { quantity: true },
  });

  return total._sum.quantity ?? 0;
}

export async function addToCart(variantId: string, quantity = 1) {
  const session = await auth();
  if (!session?.user?.id) throw new UserError("Not authenticated");

  // Validated rather than trusted: this is a public POST endpoint, and the
  // arguments arrive as JSON. Without this, a quantity of -5 is stored happily
  // (it is a valid integer) and goes on to make a cart subtotal smaller than it
  // should be; a non-string variantId reaches Prisma and surfaces as an
  // internal error.
  const id = parseOrThrow(idSchema, variantId);
  const qty = parseOrThrow(quantitySchema, quantity);

  // Confirmed before the write so a bad id produces "That item is no longer
  // available" instead of a foreign-key violation from the database. A size
  // of a draft, archived or unreviewed product is as unsellable as a switched
  // off one: checkout would refuse it as "No longer sold".
  const variant = await prisma.productVariant.findUnique({
    where: { id },
    select: { id: true, isActive: true, product: { select: { status: true } } },
  });
  if (!variant?.isActive || variant.product.status !== PRODUCT_STATUSES.PUBLISHED) {
    throw new UserError("That item is no longer available");
  }

  const cart = await prisma.cart.upsert({
    where: { userId: session.user.id },
    create: { userId: session.user.id },
    update: {},
  });

  const existing = await prisma.cartItem.findUnique({
    where: { cartId_variantId: { cartId: cart.id, variantId: id } },
  });

  if (existing) {
    // Re-validated: adding a legal quantity to an existing line can still land
    // past the per-line ceiling.
    const combined = parseOrThrow(quantitySchema, existing.quantity + qty);
    await prisma.cartItem.update({
      where: { id: existing.id },
      data: { quantity: combined },
    });
  } else {
    await prisma.cartItem.create({
      data: { cartId: cart.id, variantId: id, quantity: qty },
    });
  }

  revalidatePath("/cart");
  revalidatePath("/");
}

export async function updateCartItemQuantity(itemId: string, quantity: number) {
  const session = await auth();
  if (!session?.user?.id) throw new UserError("Not authenticated");

  const id = parseOrThrow(idSchema, itemId);

  // Zero and negative mean "remove", which is a deliberate part of this API —
  // the quantity stepper drives it. So the number is only checked for being a
  // number here; quantitySchema applies to the update branch, where the value
  // actually gets stored.
  if (typeof quantity !== "number" || !Number.isFinite(quantity)) {
    throw new UserError("Quantity must be a number");
  }

  // Scope by the item's own cart's userId, not just its id — otherwise any
  // signed-in customer can mutate another customer's cart by guessing an
  // item id (IDOR). deleteMany/updateMany with a relation filter does this
  // without a separate fetch-then-compare round trip.
  if (quantity <= 0) {
    const result = await prisma.cartItem.deleteMany({
      where: { id, cart: { userId: session.user.id } },
    });
    if (result.count === 0) throw new UserError("Cart item not found");
  } else {
    const result = await prisma.cartItem.updateMany({
      where: { id, cart: { userId: session.user.id } },
      data: { quantity: parseOrThrow(quantitySchema, quantity) },
    });
    if (result.count === 0) throw new UserError("Cart item not found");
  }

  revalidatePath("/cart");
}

export async function removeFromCart(itemId: string) {
  const session = await auth();
  if (!session?.user?.id) throw new UserError("Not authenticated");

  const result = await prisma.cartItem.deleteMany({
    where: { id: parseOrThrow(idSchema, itemId), cart: { userId: session.user.id } },
  });
  if (result.count === 0) throw new UserError("Cart item not found");

  revalidatePath("/cart");
}

export async function clearCart() {
  const session = await auth();
  if (!session?.user?.id) throw new UserError("Not authenticated");

  const cart = await prisma.cart.findUnique({
    where: { userId: session.user.id },
  });

  if (cart) {
    await prisma.cartItem.deleteMany({ where: { cartId: cart.id } });
  }

  revalidatePath("/cart");
}

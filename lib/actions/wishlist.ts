"use server";

import { publicError } from "@/lib/utils";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import { idSchema, pageSlice, parseOrError } from "@/lib/validation";
import { ACCOUNT_ITEMS_PER_PAGE, SELL_CHANNELS } from "@/lib/constants";
import { UserError } from "@/lib/user-error";

export async function addToWishlist(productId: string) {
  try {
    const session = await auth();
    if (!session?.user?.id) throw new UserError("Not authenticated");

    const parsed = parseOrError(idSchema, productId);
    if (!parsed.success) return { success: false, error: parsed.error };
    const id = parsed.data;

    await prisma.wishlistItem.upsert({
      where: {
        userId_productId: {
          userId: session.user.id,
          productId: id,
        },
      },
      update: {},
      create: {
        userId: session.user.id,
        productId: id,
      },
    });

    revalidatePath("/account/wishlist");
    return { success: true };
  } catch (error) {
    return { success: false, error: publicError(error) };
  }
}

export async function removeFromWishlist(productId: string) {
  try {
    const session = await auth();
    if (!session?.user?.id) throw new UserError("Not authenticated");

    const parsed = parseOrError(idSchema, productId);
    if (!parsed.success) return { success: false, error: parsed.error };
    const id = parsed.data;

    await prisma.wishlistItem.delete({
      where: {
        userId_productId: {
          userId: session.user.id,
          productId: id,
        },
      },
    });

    revalidatePath("/account/wishlist");
    return { success: true };
  } catch (error) {
    return { success: false, error: publicError(error) };
  }
}

/** The signed-in customer's saved products, newest first. `page` given: that page only (ACCOUNT_ITEMS_PER_PAGE). */
export async function getWishlist(page?: number) {
  const session = await auth();
  if (!session?.user?.id) return [];
  const slice = page === undefined ? undefined : pageSlice(page, ACCOUNT_ITEMS_PER_PAGE);

  return prisma.wishlistItem.findMany({
    skip: slice?.skip,
    take: slice?.take,
    where: { userId: session.user.id, product: { sellChannel: { not: SELL_CHANNELS.SHOP } } },
    include: {
      product: {
        include: {
          variants: {
            take: 1,
            orderBy: { price: "asc" },
          },
          media: {
            where: { isPrimary: true },
            take: 1,
          },
        },
      },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
}

export async function isInWishlist(productId: string) {
  const session = await auth();
  if (!session?.user?.id) return false;

  const item = await prisma.wishlistItem.findUnique({
    where: {
      userId_productId: {
        userId: session.user.id,
        productId,
      },
    },
  });

  return !!item;
}

export async function getWishlistCount() {
  const session = await auth();
  if (!session?.user?.id) return 0;

  return prisma.wishlistItem.count({
    where: { userId: session.user.id, product: { sellChannel: { not: SELL_CHANNELS.SHOP } } },
  });
}

"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import { idSchema, parseOrError } from "@/lib/validation";

export async function addToWishlist(productId: string) {
  try {
    const session = await auth();
    if (!session?.user?.id) throw new Error("Not authenticated");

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
    return { success: false, error: (error as Error).message };
  }
}

export async function removeFromWishlist(productId: string) {
  try {
    const session = await auth();
    if (!session?.user?.id) throw new Error("Not authenticated");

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
    return { success: false, error: (error as Error).message };
  }
}

export async function getWishlist() {
  const session = await auth();
  if (!session?.user?.id) return [];

  return prisma.wishlistItem.findMany({
    where: { userId: session.user.id },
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
    orderBy: { createdAt: "desc" },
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
    where: { userId: session.user.id },
  });
}

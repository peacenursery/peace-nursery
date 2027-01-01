"use server";

import { publicError } from "@/lib/utils";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";
import { requirePermission } from "@/lib/auth-guard";
import { revalidatePath } from "next/cache";
import { MEDIA_FOLDERS, ORDER_STATUSES } from "@/lib/constants";
import { z } from "zod";
import {
  idSchema,
  optionalTextSchema,
  parseOrError,
  parseOrThrow,
  ratingSchema,
} from "@/lib/validation";
import { UserError } from "@/lib/user-error";

export async function createReview(data: {
  productId: string;
  rating: number;
  title?: string;
  comment?: string;
  images?: string[];
}) {
  try {
    const session = await auth();
    if (!session?.user?.id) throw new UserError("Not authenticated");

    // A rating is rendered as stars and averaged into the product score, so an
    // out-of-range or fractional value corrupts every aggregate that reads it.
    // Nothing upstream enforced the 1-5 range: a rating of 0 stored cleanly.
    const productId = parseOrThrow(idSchema, data.productId);
    const rating = parseOrThrow(ratingSchema, data.rating);
    const title = parseOrThrow(optionalTextSchema(200), data.title);
    const comment = parseOrThrow(optionalTextSchema(5_000), data.comment);

    const hasOrdered = await prisma.orderItem.findFirst({
      where: {
        order: {
          userId: session.user.id,
          status: ORDER_STATUSES.DELIVERED,
        },
        variant: { productId },
      },
    });

    const review = await prisma.review.create({
      data: {
        productId,
        userId: session.user.id,
        rating,
        title,
        comment,
        // Only this app's review uploads: a review is public, so any other
        // private key (a damage photo, a doorstep proof) must not ride along.
        images: Array.isArray(data.images)
          ? data.images
              .slice(0, 10)
              .map(String)
              .filter((k) => k.startsWith(`${MEDIA_FOLDERS.REVIEWS}/`) && !k.includes("..") && k.length <= 512)
          : [],
        isVerified: !!hasOrdered,
      },
    });

    revalidatePath(`/products`);
    return { success: true, review };
  } catch (error) {
    // The one-review-per-product constraint surfaces as P2002. Translated here
    // so the customer reads a sentence rather than a database error.
    if ((error as { code?: string }).code === "P2002") {
      return { success: false, error: "You have already reviewed this product" };
    }
    return { success: false, error: publicError(error) };
  }
}

export type ProductRating = { average: number; count: number };

/**
 * Ratings for a whole grid of products, in one query.
 *
 * The product cards show a rating pill, and doing that with getProductRating
 * would be one round trip per card — twelve queries to render one page of the
 * shop. A groupBy aggregates in the database instead, and returns nothing at
 * all for products with no approved reviews, which is what lets the card omit
 * the pill rather than print "0.0".
 */
export async function getRatingsForProducts(
  productIds: string[]
): Promise<Record<string, ProductRating>> {
  if (productIds.length === 0) return {};

  const rows = await prisma.review.groupBy({
    by: ["productId"],
    where: { productId: { in: productIds }, isApproved: true },
    _avg: { rating: true },
    _count: { rating: true },
  });

  const ratings: Record<string, ProductRating> = {};
  for (const row of rows) {
    const average = row._avg.rating;
    if (average === null || row._count.rating === 0) continue;
    ratings[row.productId] = {
      average: Math.round(average * 10) / 10,
      count: row._count.rating,
    };
  }

  return ratings;
}

export async function getProductRating(productId: string) {
  // One row per star level (five at most) instead of one row per review: the
  // distribution is the only thing the page needs, and the average and count
  // both fall out of it. Pulling every review's rating over the wire grew with
  // the product's popularity.
  const grouped = await prisma.review.groupBy({
    by: ["rating"],
    where: { productId, isApproved: true },
    _count: { rating: true },
  });

  const distribution: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let count = 0;
  let sum = 0;
  for (const row of grouped) {
    const n = row._count.rating;
    distribution[row.rating] = (distribution[row.rating] ?? 0) + n;
    count += n;
    sum += row.rating * n;
  }

  if (count === 0) {
    return { average: 0, count: 0, distribution };
  }

  return {
    average: Math.round((sum / count) * 10) / 10,
    count,
    distribution,
  };
}

export async function getUserReviews() {
  const session = await auth();
  if (!session?.user?.id) return [];

  return prisma.review.findMany({
    where: { userId: session.user.id },
    include: {
      product: {
        include: {
          media: { where: { isPrimary: true }, take: 1 },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });
}

export async function moderateReview(reviewId: string, approved: boolean) {
  try {
    await requirePermission("product", "update");
    const idParsed = parseOrError(idSchema, reviewId);
    if (!idParsed.success) return { success: false, error: idParsed.error };
    const approvedParsed = parseOrError(z.boolean(), approved);
    if (!approvedParsed.success) {
      return { success: false, error: approvedParsed.error };
    }

    const review = await prisma.review.update({
      where: { id: idParsed.data },
      data: { isApproved: approvedParsed.data, rejectedAt: approvedParsed.data ? null : new Date() },
    });
    await recordAudit({ action: approvedParsed.data ? "APPROVED" : "HIDDEN", resource: "review", resourceId: review.productId });

    revalidatePath("/admin/reviews");
    revalidatePath(`/products`);
    return { success: true, review };
  } catch (error) {
    return { success: false, error: publicError(error) };
  }
}

export async function getPendingReviews(page = 1, limit = 20) {
  await requirePermission("product", "read");
  const [data, total] = await Promise.all([
    prisma.review.findMany({
      where: { isApproved: false, rejectedAt: null },
      include: {
        user: { select: { id: true, name: true, email: true, image: true } },
        product: {
          include: { media: { where: { isPrimary: true }, take: 1 } },
        },
      },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.review.count({ where: { isApproved: false, rejectedAt: null } }),
  ]);

  return {
    data,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
}

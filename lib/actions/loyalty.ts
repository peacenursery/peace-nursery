"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { getPointsBalance } from "@/lib/loyalty";
import { ACCOUNT_ITEMS_PER_PAGE, POINTS_REASONS } from "@/lib/constants";
import { pageSlice } from "@/lib/validation";

/**
 * Customer-facing reads of the Peace Points ledger. Everything scopes by the
 * session user id in the WHERE clause; there is no action here that lets a
 * customer change their own balance, because every credit and debit is a
 * consequence of an order or the expiry sweep.
 */

export async function getMyPointsSummary(): Promise<{
  balance: number;
  expiringSoon: { points: number; on: Date } | null;
} | null> {
  const session = await auth();
  if (!session?.user?.id) return null;
  const userId = session.user.id;

  // The next batch that will lapse, so the account page can say so rather
  // than letting points quietly vanish. Independent of the balance, so the
  // two reads run together.
  const [balance, nextBatch] = await Promise.all([
    getPointsBalance(userId),
    prisma.pointsLedger.findFirst({
      where: {
        userId,
        reason: POINTS_REASONS.EARNED_ORDER,
        expiredAt: null,
        expiresAt: { not: null },
      },
      orderBy: { expiresAt: "asc" },
      select: { delta: true, expiresAt: true },
    }),
  ]);

  return {
    balance,
    expiringSoon:
      nextBatch?.expiresAt && balance > 0
        ? {
            // Never promise more expiring than the customer actually holds.
            points: Math.min(nextBatch.delta, balance),
            on: nextBatch.expiresAt,
          }
        : null,
  };
}

/** The signed-in customer's points lines, newest first: the latest `limit`, or `page` of ACCOUNT_ITEMS_PER_PAGE when given. */
export async function getMyPointsHistory(limit = 50, page?: number) {
  const session = await auth();
  if (!session?.user?.id) return [];
  const slice = page === undefined ? undefined : pageSlice(page, ACCOUNT_ITEMS_PER_PAGE);

  return prisma.pointsLedger.findMany({
    where: { userId: session.user.id },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: slice?.skip,
    take: slice?.take ?? Math.min(Math.max(1, Math.trunc(Number(limit)) || 50), 200),
    select: {
      id: true,
      delta: true,
      reason: true,
      note: true,
      createdAt: true,
      expiresAt: true,
      order: { select: { orderNumber: true, id: true } },
    },
  });
}

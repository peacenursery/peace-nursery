import "server-only";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import {
  MIN_REDEEMABLE_POINTS,
  POINTS_EXPIRY_MONTHS,
  POINTS_REASONS,
  maxRedeemablePoints,
  pointsForOrderValue,
  pointsToPaise,
} from "@/lib/constants";
import { UserError } from "@/lib/user-error";

/**
 * Peace Points.
 *
 * The ledger is the only truth: a balance is `SUM(delta)`, never a stored
 * counter. Awarding and spending are made idempotent by a unique constraint
 * on (orderId, reason) rather than by checking-then-inserting, so two
 * concurrent "mark delivered" calls cannot double-credit an order.
 */

/** Current spendable balance. Expired points have already been debited. */
export async function getPointsBalance(userId: string): Promise<number> {
  const result = await prisma.pointsLedger.aggregate({
    where: { userId },
    _sum: { delta: true },
  });
  return result._sum.delta ?? 0;
}

// The pure maths lives in lib/constants.ts so the checkout UI can reason
// about the cap without importing this Prisma-touching module. Re-exported
// here so callers that already think in terms of "loyalty" keep working.
export { maxRedeemablePoints, pointsToPaise };

/**
 * Resolve a requested redemption against the live balance and the cart.
 * Returns the points actually spendable and their paise value — never more
 * than requested, never more than allowed.
 */
export async function resolveRedemption(
  userId: string,
  requestedPoints: number,
  subtotalPaise: number
): Promise<{ points: number; discountPaise: number }> {
  if (!Number.isFinite(requestedPoints) || requestedPoints <= 0) {
    return { points: 0, discountPaise: 0 };
  }
  const balance = await getPointsBalance(userId);
  const allowed = maxRedeemablePoints(balance, subtotalPaise);
  const points = Math.min(Math.floor(requestedPoints), allowed);
  if (points < MIN_REDEEMABLE_POINTS) return { points: 0, discountPaise: 0 };
  return { points, discountPaise: pointsToPaise(points) };
}

function expiryDate(from: Date): Date {
  const d = new Date(from);
  d.setMonth(d.getMonth() + POINTS_EXPIRY_MONTHS);
  return d;
}

/**
 * Debit points for an order. Runs INSIDE the caller's transaction — the same
 * pattern redeemCoupon uses — so a failure here rolls back the order and its
 * inventory reservation together rather than stranding an order that was
 * discounted with points nobody was charged for.
 *
 * Re-checks the balance against the ledger inside the transaction: the value
 * quoted at checkout was computed earlier, and the customer may have spent
 * the same points on a parallel order in between.
 */
export async function redeemPointsForOrder(
  tx: Prisma.TransactionClient,
  userId: string,
  orderId: string,
  points: number
): Promise<void> {
  if (points <= 0) return;

  // Serialise a user's concurrent redemptions so the balance check below
  // cannot race. Same advisory-lock approach as coupon redemption, keyed on
  // the user rather than the coupon.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('points:' || ${userId}))`;

  const current = await tx.pointsLedger.aggregate({
    where: { userId },
    _sum: { delta: true },
  });
  const balance = current._sum.delta ?? 0;
  if (balance < points) {
    throw new UserError("You don't have enough points for this order");
  }

  await tx.pointsLedger.create({
    data: {
      userId,
      delta: -points,
      reason: POINTS_REASONS.REDEEMED_ORDER,
      orderId,
    },
  });
}

/**
 * Credit points for a delivered order. Idempotent through the unique
 * (orderId, reason) constraint: a second call for the same order hits it and
 * is swallowed, so re-marking an order DELIVERED never double-credits.
 *
 * Points are earned on what the customer actually paid, so an order paid
 * partly in points does not re-earn on the points half.
 */
export async function awardPointsForOrder(orderId: string): Promise<number> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { id: true, userId: true, total: true },
  });
  if (!order) return 0;

  const points = pointsForOrderValue(Number(order.total));
  if (points <= 0) return 0;

  try {
    await prisma.pointsLedger.create({
      data: {
        userId: order.userId,
        delta: points,
        reason: POINTS_REASONS.EARNED_ORDER,
        orderId: order.id,
        expiresAt: expiryDate(new Date()),
      },
    });
    return points;
  } catch (error) {
    // P2002 — this order has already been credited. That is the idempotency
    // guard doing its job, not a failure.
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code?: string }).code === "P2002"
    ) {
      return 0;
    }
    throw error;
  }
}

/**
 * Return points a customer spent on an order that was later refunded, and
 * claw back points that order earned. Idempotent on (orderId, reason).
 */
export async function reversePointsForOrder(orderId: string): Promise<void> {
  const rows = await prisma.pointsLedger.findMany({
    where: {
      orderId,
      reason: { in: [POINTS_REASONS.EARNED_ORDER, POINTS_REASONS.REDEEMED_ORDER] },
    },
    select: { userId: true, delta: true },
  });
  if (rows.length === 0) return;

  // One reversing row for the net of what this order did, so the customer
  // gets their spent points back and loses what the order earned.
  const net = rows.reduce((sum, r) => sum + r.delta, 0);
  if (net === 0) return;

  try {
    await prisma.pointsLedger.create({
      data: {
        userId: rows[0].userId,
        delta: -net,
        reason: POINTS_REASONS.REFUNDED_ORDER,
        orderId,
        expiresAt: net < 0 ? expiryDate(new Date()) : null,
      },
    });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code?: string }).code === "P2002"
    ) {
      return;
    }
    throw error;
  }
}

export interface PointsExpirySweepResult {
  batches: number;
  pointsExpired: number;
}

/**
 * Expire earned batches past their date.
 *
 * Points are spent oldest-batch-first in spirit but the ledger does not track
 * which batch a spend came from, so a batch expires for whatever remains of
 * the balance after everything already spent — capped at the batch size and
 * never below zero. Marking `expiredAt` makes the sweep idempotent: a batch
 * can only ever be charged once.
 */
export async function sweepExpiredPoints(
  now = new Date()
): Promise<PointsExpirySweepResult> {
  const due = await prisma.pointsLedger.findMany({
    where: {
      reason: POINTS_REASONS.EARNED_ORDER,
      expiredAt: null,
      expiresAt: { not: null, lte: now },
    },
    orderBy: { createdAt: "asc" },
    select: { id: true, userId: true, delta: true },
    take: 500,
  });

  let pointsExpired = 0;

  for (const batch of due) {
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('points:' || ${batch.userId}))`;

      const agg = await tx.pointsLedger.aggregate({
        where: { userId: batch.userId },
        _sum: { delta: true },
      });
      const balance = agg._sum.delta ?? 0;

      // Never expire more than the customer still holds: points already spent
      // must not be taken a second time and push the balance negative.
      const amount = Math.max(0, Math.min(batch.delta, balance));

      if (amount > 0) {
        await tx.pointsLedger.create({
          data: {
            userId: batch.userId,
            delta: -amount,
            reason: POINTS_REASONS.EXPIRED,
            note: `Expired points earned on ${batch.id}`,
          },
        });
        pointsExpired += amount;
      }

      await tx.pointsLedger.update({
        where: { id: batch.id },
        data: { expiredAt: now },
      });
    });
  }

  return { batches: due.length, pointsExpired };
}

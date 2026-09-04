import { prisma } from "@/lib/prisma";
import { SEGMENT_THRESHOLDS, SEGMENT_SLUGS } from "@/lib/constants";

/**
 * Which customer segments does this user currently belong to?
 *
 * The commerce rule engine already exposes `user.segments` as a condition
 * field (lib/commerce/evaluator.ts) and a CustomerSegment model already
 * exists — but buildCommerceContext hardcoded an empty array, so every
 * segment-targeted rule an admin wrote matched nothing, silently. This is
 * what makes those rules real.
 *
 * Computed on read rather than denormalised onto User. It is two aggregate
 * queries against indexed columns, and a stale segment is a wrong price —
 * the correctness of computing it fresh is worth more than the saved
 * milliseconds until a profile says otherwise.
 *
 * Cancelled orders are excluded from spend and counts: a customer who
 * ordered ₹30,000 and cancelled it all is not a VIP.
 */
type SegmentFacts = {
  orderCount: number;
  lifetimeSpend: number;
  hasQuickOrder: boolean;
};

/**
 * The single definition of segment membership. Both the per-user and the
 * batched paths funnel through this — stating the rules twice is how the two
 * quietly drift into disagreeing about who is a VIP.
 */
function classify({ orderCount, lifetimeSpend, hasQuickOrder }: SegmentFacts): string[] {
  const segments: string[] = [];

  if (orderCount === 0) segments.push(SEGMENT_SLUGS.NEW_USER);
  if (orderCount === 1) segments.push(SEGMENT_SLUGS.FIRST_ORDER);
  if (orderCount >= SEGMENT_THRESHOLDS.REPEAT_CUSTOMER_ORDERS) {
    segments.push(SEGMENT_SLUGS.REPEAT_CUSTOMER);
  }
  if (lifetimeSpend >= SEGMENT_THRESHOLDS.HIGH_VALUE_RUPEES) {
    segments.push(SEGMENT_SLUGS.HIGH_VALUE);
  }
  if (lifetimeSpend >= SEGMENT_THRESHOLDS.VIP_RUPEES) {
    segments.push(SEGMENT_SLUGS.VIP);
  }
  if (hasQuickOrder) segments.push(SEGMENT_SLUGS.QUICK_CUSTOMER);

  return segments;
}

export async function evaluateUserSegments(userId: string): Promise<string[]> {
  const [counts, spend, quickOrders] = await Promise.all([
    prisma.order.count({
      where: { userId, status: { notIn: ["CANCELLED"] } },
    }),
    prisma.order.aggregate({
      where: { userId, status: { notIn: ["CANCELLED"] } },
      _sum: { total: true },
    }),
    prisma.order.count({
      where: { userId, commerceMode: "QUICK", status: { notIn: ["CANCELLED"] } },
    }),
  ]);

  return classify({
    orderCount: counts,
    lifetimeSpend: Number(spend._sum.total ?? 0),
    hasQuickOrder: quickOrders > 0,
  });
}

/**
 * Batch variant for admin listings, so a page of customers costs three
 * queries rather than three per row.
 */
export async function evaluateSegmentsForUsers(
  userIds: string[]
): Promise<Map<string, string[]>> {
  const result = new Map<string, string[]>();
  if (userIds.length === 0) return result;

  const [grouped, quickGrouped] = await Promise.all([
    prisma.order.groupBy({
      by: ["userId"],
      where: { userId: { in: userIds }, status: { notIn: ["CANCELLED"] } },
      _count: { _all: true },
      _sum: { total: true },
    }),
    prisma.order.groupBy({
      by: ["userId"],
      where: {
        userId: { in: userIds },
        commerceMode: "QUICK",
        status: { notIn: ["CANCELLED"] },
      },
      _count: { _all: true },
    }),
  ]);

  const quickByUser = new Set(quickGrouped.map((g) => g.userId));

  for (const userId of userIds) {
    const row = grouped.find((g) => g.userId === userId);
    result.set(
      userId,
      classify({
        orderCount: row?._count._all ?? 0,
        lifetimeSpend: Number(row?._sum.total ?? 0),
        hasQuickOrder: quickByUser.has(userId),
      })
    );
  }

  return result;
}
